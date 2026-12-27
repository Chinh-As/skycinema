import type {
  CreateSeatHoldResponse,
  ReleaseSeatHoldResponse,
  SeatHoldDetailResponse,
  SeatLayoutItem,
  SeatMapItem,
  SeatStatusDto,
  ShowtimeSeatsResponse,
} from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';
import {
  ONLINE_SALES_CUTOFF_MS,
  type BookingsRepository,
} from './bookings.repository';
import type { BookingActor, BookingRequestContext } from './guest-session';
import type { SeatLayoutProvider } from './seat-layout-provider';
import type { SeatEventBus } from './seat-stream';

const MAX_SEAT_UNITS = 8;

export class SeatHoldService {
  constructor(
    private readonly repository: BookingsRepository,
    private readonly layoutProvider: SeatLayoutProvider,
    private readonly seatEventBus?: SeatEventBus,
  ) {}

  async getShowtimeSeatMap(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeSeatsResponse['data']> {
    const provided = await this.layoutProvider.getShowtimeLayout(showtimeId);
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${showtimeId}".`,
      );
    }

    const { layout, source } = provided;
    const occupancy = await this.repository.getActiveOccupanciesForShowtime(
      showtimeId,
      actor,
    );

    const myHeldSet = new Set(occupancy.activeHold?.seatIds ?? []);
    const startsAtMs = Date.parse(layout.startsAtIso);
    const onlineBookingClosed =
      !Number.isNaN(startsAtMs) &&
      startsAtMs - occupancy.serverNow.getTime() <= ONLINE_SALES_CUTOFF_MS;

    const seats: SeatMapItem[] = layout.seats.map((seat) => {
      let status: SeatStatusDto = 'available';
      if (occupancy.soldSeatIds.has(seat.id)) {
        status = 'sold';
      } else if (seat.isAvailable === false) {
        status = 'unavailable';
      } else if (myHeldSet.has(seat.id)) {
        status = 'held_by_me';
      } else if (occupancy.heldByOtherSeatIds.has(seat.id)) {
        status = 'held_by_other';
      }
      return { ...seat, status };
    });

    return {
      ...layout,
      onlineBookingClosed,
      serverNowIso: occupancy.serverNow.toISOString(),
      layoutSource: source,
      seats,
      activeHold: occupancy.activeHold,
    };
  }

  async holdSeats(
    showtimeId: string,
    rawSeatIds: readonly string[],
    actor: BookingActor,
    expectedTicketCount?: number,
    studentSeatIds: string[] = [],
  ): Promise<CreateSeatHoldResponse['data']> {
    const provided = await this.layoutProvider.getShowtimeLayout(showtimeId);
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${showtimeId}".`,
      );
    }

    const { layout } = provided;
    const uniqueSeatIds = Array.from(new Set(rawSeatIds));
    const studentIds = new Set(studentSeatIds);
    if (
      studentIds.size !== studentSeatIds.length ||
      studentSeatIds.some((id) => !uniqueSeatIds.includes(id))
    )
      throw new BookingsError(
        400,
        'INVALID_SEAT_SELECTION',
        'Ghế HSSV-U22 phải thuộc danh sách ghế đã chọn và không được trùng.',
      );
    const seatById = new Map(layout.seats.map((s) => [s.id, s]));

    const selectedSeats: SeatLayoutItem[] = [];
    for (const seatId of uniqueSeatIds) {
      const seat = seatById.get(seatId);
      if (!seat) {
        throw new BookingsError(
          400,
          'INVALID_SEAT_SELECTION',
          `Ghế "${seatId}" không tồn tại trong suất chiếu này.`,
        );
      }
      if (seat.isAvailable === false) {
        throw new BookingsError(
          409,
          'SEAT_UNAVAILABLE',
          `Ghế "${seat.code}" hiện không khả dụng (đang bảo trì hoặc tạm khóa).`,
          {
            unavailableSeatIds: [seat.id],
            unavailableSeatCodes: [seat.code],
          },
        );
      }
      selectedSeats.push(
        studentIds.has(seat.id)
          ? { ...seat, priceVnd: seat.studentPriceVnd ?? seat.priceVnd }
          : seat,
      );
    }

    const selectedSet = new Set(uniqueSeatIds);
    const seatsByPair = new Map<string, SeatLayoutItem[]>();
    for (const seat of layout.seats) {
      if (seat.pairId) {
        const list = seatsByPair.get(seat.pairId) ?? [];
        list.push(seat);
        seatsByPair.set(seat.pairId, list);
      }
    }

    for (const seat of selectedSeats) {
      if (seat.pairId) {
        const pairMembers = seatsByPair.get(seat.pairId) ?? [];
        if (pairMembers.some((member) => !selectedSet.has(member.id))) {
          throw new BookingsError(
            400,
            'COUPLE_SEAT_INCOMPLETE',
            `Ghế đôi (${seat.code}) phải được chọn trọn cặp.`,
          );
        }
      }
    }

    const totalUnits = selectedSeats.reduce(
      (sum, seat) => sum + seat.seatCount,
      0,
    );
    if (
      expectedTicketCount !== undefined &&
      expectedTicketCount !== totalUnits
    ) {
      throw new BookingsError(
        400,
        'SEAT_COUNT_MISMATCH',
        `Số chỗ đã chọn (${totalUnits}) chưa khớp số vé đã chọn (${expectedTicketCount}).`,
        { expectedTicketCount, actualTicketCount: totalUnits },
      );
    }
    if (totalUnits > MAX_SEAT_UNITS) {
      throw new BookingsError(
        400,
        'SEAT_LIMIT_EXCEEDED',
        `Tối đa ${MAX_SEAT_UNITS} chỗ mỗi lượt đặt (ghế đôi tính 2 chỗ).`,
      );
    }

    const hold = await this.repository.createOrReplaceHoldAtomic({
      showtimeId,
      startsAt: new Date(layout.startsAtIso),
      verifyLayout: provided.source === 'cinemas_api',
      actor,
      seats: selectedSeats,
      studentSeatIds,
    });

    await this.seatEventBus?.publish({
      showtimeId,
      changedSeats: [
        ...(hold.releasedSeatIds ?? []).map((seatId) => ({
          seatId,
          status: 'available' as const,
        })),
        ...hold.seatIds.map((seatId) => ({
          seatId,
          status: 'held_by_other' as const,
        })),
      ],
      serverNowIso: hold.serverNow.toISOString(),
    });

    return {
      holdId: hold.holdId,
      showtimeId: hold.showtimeId,
      seatIds: hold.seatIds,
      seatCodes: hold.seatCodes,
      ...(studentSeatIds.length ? { studentSeatIds } : {}),
      expiresAtIso: hold.expiresAt.toISOString(),
      serverNowIso: hold.serverNow.toISOString(),
      subtotalVnd: hold.subtotalVnd,
    };
  }

  async releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseSeatHoldResponse['data']> {
    const result = await this.repository.releaseHold(holdId, actor);
    if (result.showtimeId && result.seatIds?.length) {
      await this.seatEventBus?.publish({
        showtimeId: result.showtimeId,
        changedSeats: result.seatIds.map((seatId) => ({
          seatId,
          status: 'available' as const,
        })),
        serverNowIso: new Date().toISOString(),
      });
    }
    return {
      released: result.released,
      holdId: result.holdId,
      status: result.status,
    };
  }

  async getSeatHoldDetail(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<SeatHoldDetailResponse['data']> {
    const hold = await this.repository.getHoldById(holdId, context);
    const provided = await this.layoutProvider.getShowtimeLayout(
      hold.showtimeId,
    );
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${hold.showtimeId}".`,
      );
    }

    const { layout } = provided;
    return {
      holdId: hold.holdId,
      showtimeId: hold.showtimeId,
      movieId: layout.movieId,
      movieTitle: layout.movieTitle,
      ageRating: layout.ageRating,
      formatLabel: layout.formatLabel,
      cinemaId: layout.cinemaId,
      cinemaName: layout.cinemaName,
      roomName: layout.roomName,
      startsAtIso: layout.startsAtIso,
      seats: hold.seats.map((s) => ({
        id: s.seatId,
        code: s.seatCode,
        type: s.seatType,
        isStudent: s.isStudent,
        seatCount: s.seatCount,
        unitPriceVnd: s.unitPriceVnd,
      })),
      seatsSubtotalVnd: hold.seatsSubtotalVnd,
      expiresAtIso: hold.expiresAt.toISOString(),
      serverNowIso: hold.serverNow.toISOString(),
    };
  }
}
