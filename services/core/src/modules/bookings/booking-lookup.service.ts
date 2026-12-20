import type {
  BookingDetailResponse,
  LookupBookingSummary,
} from '@skycinema/contracts';
import {
  resolveBookingShowtime,
  resolveBookingVisibility,
  toBookingDetailData,
} from './booking-helpers';
import { BookingsError } from './bookings.errors';
import type { BookingsRepository } from './bookings.repository';
import type { BookingRequestContext } from './guest-session';
import { maskEmail, maskFullName, maskPhone } from './pii-masking';
import type { SeatLayoutProvider } from './seat-layout-provider';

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
}
