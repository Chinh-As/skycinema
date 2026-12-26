import type {
  BookingDetailResponse,
  BookingStatusDto,
  LookupBookingSummary,
  UserBookingListItem,
  UserBookingListQuery,
  UserBookingListResponse,
} from '@skycinema/contracts';
import {
  resolveBookingShowtime,
  resolveBookingVisibility,
  toBookingDetailData,
} from './booking-helpers';
import { BookingsError } from './bookings.errors';
import type { BookingsRepository } from './bookings.repository';
import type { UserBookingSummaryRecord } from './bookings.repository.types';
import type { BookingRequestContext } from './guest-session';
import { maskEmail, maskFullName, maskPhone } from './pii-masking';
import type { SeatLayoutProvider } from './seat-layout-provider';

function isUpcomingBooking(
  status: BookingStatusDto,
  startsAtIso: string,
  serverNowMs: number,
): boolean {
  if (status === 'pending_payment') return true;
  if (status === 'confirmed') {
    const startsMs = Date.parse(startsAtIso);
    return Number.isNaN(startsMs) || startsMs > serverNowMs;
  }
  return false;
}

export class BookingLookupService {
  constructor(
    private readonly repository: BookingsRepository,
    private readonly layoutProvider: SeatLayoutProvider,
  ) {}

  async getBookingDetail(
    idOrCode: string,
    context: BookingRequestContext,
  ): Promise<BookingDetailResponse['data']> {
    const record = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        `Không tìm thấy đơn đặt chỗ "${idOrCode}".`,
      );
    }

    const showtime = await resolveBookingShowtime(
      record,
      this.repository,
      this.layoutProvider,
    );
    const visibility = resolveBookingVisibility(
      record,
      showtime.cinemaId,
      context,
    );
    return toBookingDetailData(record, showtime, visibility);
  }

  async lookupGuestBooking(
    bookingCode: string,
    email: string,
  ): Promise<{ bookingId: string; summary: LookupBookingSummary }> {
    const record = await this.repository.lookupBookingByCodeAndEmail(
      bookingCode,
      email,
    );
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_LOOKUP_FAILED',
        'Không tìm thấy đơn đặt chỗ khớp với mã đặt chỗ và email đã nhập.',
      );
    }

    const showtime = await resolveBookingShowtime(
      record,
      this.repository,
      this.layoutProvider,
    );

    return {
      bookingId: record.id,
      summary: {
        id: record.id,
        bookingCode: record.bookingCode,
        status: record.status,
        showtimeId: record.showtimeId,
        movieTitle: showtime.movieTitle,
        cinemaName: showtime.cinemaName,
        roomName: showtime.roomName,
        startsAtIso: showtime.startsAtIso,
        seatCodes: record.seats.map((s) => s.seatCode),
        totalVnd: record.totalVnd,
        holdExpiresAtIso: record.holdExpiresAt.toISOString(),
        customerNameMasked: maskFullName(record.customerName),
        customerEmailMasked: maskEmail(record.customerEmail),
        customerPhoneMasked: maskPhone(record.customerPhone),
      },
    };
  }

  private async resolveUserBookingShowtime(
    record: UserBookingSummaryRecord,
  ): Promise<{
    movieTitle: string;
    cinemaId: string;
    cinemaName: string;
    roomName: string;
    startsAtIso: string;
  }> {
    if (record.showtimeSnapshot) {
      return record.showtimeSnapshot;
    }

    try {
      const provided = await this.layoutProvider.getShowtimeLayout(
        record.showtimeId,
      );
      if (provided) {
        return {
          movieTitle: provided.layout.movieTitle,
          cinemaId: provided.layout.cinemaId,
          cinemaName: provided.layout.cinemaName,
          roomName: provided.layout.roomName,
          startsAtIso: provided.layout.startsAtIso,
        };
      }
    } catch (err) {
      if (
        !(err instanceof BookingsError) ||
        err.code !== 'UPSTREAM_CINEMAS_UNAVAILABLE'
      ) {
        throw err;
      }
    }

    if (this.repository.findHistoricalShowtimeSnapshot) {
      const historical = await this.repository.findHistoricalShowtimeSnapshot(
        record.showtimeId,
      );
      if (historical) {
        return historical;
      }
    }

    return {
      movieTitle: 'Suất chiếu',
      cinemaId: 'unknown-cinema',
      cinemaName: 'SkyCinema',
      roomName: 'Phòng chiếu',
      startsAtIso: record.createdAt.toISOString(),
    };
  }

  async listUserBookings(
    userId: string,
    query: UserBookingListQuery,
  ): Promise<UserBookingListResponse['data']> {
    const { bookings: records, serverNow } =
      await this.repository.listBookingsByUserId(userId);

    const upcomingItems: UserBookingListItem[] = [];
    const historyItems: UserBookingListItem[] = [];
    const allItems: UserBookingListItem[] = [];

    for (const record of records) {
      const snapshot = await this.resolveUserBookingShowtime(record);
      const item: UserBookingListItem = {
        bookingId: record.id,
        bookingCode: record.bookingCode,
        status: record.status,
        showtimeId: record.showtimeId,
        movieTitle: snapshot.movieTitle,
        cinemaId: snapshot.cinemaId,
        cinemaName: snapshot.cinemaName,
        roomName: snapshot.roomName,
        startsAtIso: snapshot.startsAtIso,
        seats: record.seats.map((seat) => ({
          code: seat.seatCode,
          type: seat.seatType,
          priceVnd: seat.unitPriceVnd,
          isStudent: seat.isStudent,
          seatCount: seat.seatCount,
        })),
        totalVnd: record.totalVnd,
        holdExpiresAtIso:
          record.status === 'pending_payment'
            ? record.holdExpiresAt.toISOString()
            : null,
        createdAtIso: record.createdAt.toISOString(),
        refundStatus: record.refundStatus,
        refundAmountVnd: record.refundAmountVnd,
      };
      allItems.push(item);
      if (
        isUpcomingBooking(item.status, item.startsAtIso, serverNow.getTime())
      ) {
        upcomingItems.push(item);
      } else {
        historyItems.push(item);
      }
    }

    const counts = {
      upcoming: upcomingItems.length,
      history: historyItems.length,
    };
    const selected =
      query.tab === 'upcoming'
        ? upcomingItems
        : query.tab === 'history'
          ? historyItems
          : allItems;
    const total = selected.length;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const safePage = Math.min(query.page, totalPages);
    const paged = selected.slice(
      (safePage - 1) * query.pageSize,
      safePage * query.pageSize,
    );

    return {
      bookings: paged,
      counts,
      pagination: {
        page: safePage,
        pageSize: query.pageSize,
        total,
        totalPages,
      },
      serverNowIso: serverNow.toISOString(),
    };
  }
}
