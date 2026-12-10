import type {
  CreateSeatHoldResponse,
  ReleaseSeatHoldResponse,
  SeatLayoutItem,
  SeatMapItem,
  SeatStatusDto,
  ShowtimeSeatsResponse,
} from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';
import type { BookingActor } from './guest-session';
import {
  ONLINE_SALES_CUTOFF_MS,
  type BookingsRepository,
} from './bookings.repository';
import type { SeatLayoutProvider } from './seat-layout-provider';

const MAX_SEAT_UNITS = 8;

export class BookingsService {
  private readonly repository: BookingsRepository;
  private readonly layoutProvider: SeatLayoutProvider;

  constructor(
    repository: BookingsRepository,
    layoutProvider: SeatLayoutProvider,
  ) {
    this.repository = repository;
    this.layoutProvider = layoutProvider;
  }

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
      } else if (myHeldSet.has(seat.id)) {
        status = 'held_by_me';
      } else if (occupancy.heldByOtherSeatIds.has(seat.id)) {
        status = 'held_by_other';
      }
      return {
        ...seat,
        status,
      };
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
      selectedSeats.push(seat);
    }

    // Enforce whole couple-pair selection if a pairId spans multiple seat records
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
        const hasMissingHalf = pairMembers.some(
          (member) => !selectedSet.has(member.id),
        );
        if (hasMissingHalf) {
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
    if (totalUnits > MAX_SEAT_UNITS) {
      throw new BookingsError(
        400,
        'SEAT_LIMIT_EXCEEDED',
        `Tối đa ${MAX_SEAT_UNITS} chỗ mỗi lượt đặt (ghế đôi tính 2 chỗ).`,
      );
    }

    const startsAt = new Date(layout.startsAtIso);
    const hold = await this.repository.createOrReplaceHoldAtomic({
      showtimeId,
      startsAt,
      actor,
      seats: selectedSeats,
    });

    return {
      holdId: hold.holdId,
      showtimeId: hold.showtimeId,
      seatIds: hold.seatIds,
      seatCodes: hold.seatCodes,
      expiresAtIso: hold.expiresAt.toISOString(),
      serverNowIso: hold.serverNow.toISOString(),
      subtotalVnd: hold.subtotalVnd,
    };
  }

  async releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseSeatHoldResponse['data']> {
    return this.repository.releaseHold(holdId, actor);
  }
}
