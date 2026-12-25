import type {
  BookingDetailData,
  BookingVisibilityDto,
  ShowtimeLayout,
} from '@skycinema/contracts';
import type { Knex } from 'knex';
import { BookingsError } from './bookings.errors';
import { hasStaffCinemaScope } from '../auth/middleware';
import type { AuthenticatedUser } from '../auth/types';
import { isBookingContextOwner } from './guest-session';
import type {
  BookingDetailRecord,
  BookingShowtimeSnapshot,
  BookingsRepository,
} from './bookings.repository';
import type { ComboCatalogProvider } from './combo-catalog-provider';
import type { BookingRequestContext } from './guest-session';
import type { PaymentServiceClient } from './payment-client';
import { maskEmail, maskFullName, maskPhone } from './pii-masking';
import type { SeatLayoutProvider } from './seat-layout-provider';
import { findStaffShowtimeScope } from './booking-audience.repository';

export interface StaffShowtimeScope {
  showtimeId: string;
  cinemaId: string;
}

export interface BookingsServiceDeps {
  repository: BookingsRepository;
  layoutProvider: SeatLayoutProvider;
  comboCatalogProvider: ComboCatalogProvider;
  paymentServiceClient: PaymentServiceClient;
  paymentCallbackSecret: string;
}

export function toShowtimeSnapshot(
  layout: ShowtimeLayout,
): BookingShowtimeSnapshot {
  return {
    showtimeId: layout.showtimeId,
    movieId: layout.movieId,
    movieTitle: layout.movieTitle,
    ageRating: layout.ageRating,
    formatLabel: layout.formatLabel,
    cinemaId: layout.cinemaId,
    cinemaName: layout.cinemaName,
    roomName: layout.roomName,
    startsAtIso: layout.startsAtIso,
  };
}

export function toBookingDetailData(
  record: BookingDetailRecord,
  showtime: BookingShowtimeSnapshot,
  visibility: BookingVisibilityDto,
): BookingDetailData {
  return {
    id: record.id,
    bookingCode: record.bookingCode,
    status: record.status,
    visibility,
    showtime: {
      showtimeId: showtime.showtimeId,
      movieId: showtime.movieId,
      movieTitle: showtime.movieTitle,
      ageRating: showtime.ageRating,
      formatLabel: showtime.formatLabel,
      cinemaId: showtime.cinemaId,
      cinemaName: showtime.cinemaName,
      roomName: showtime.roomName,
      startsAtIso: showtime.startsAtIso,
    },
    seats: record.seats.map((s) => ({ ...s })),
    combos: record.combos.map((c) => ({ ...c })),
    seatsSubtotalVnd: record.seatsSubtotalVnd,
    combosSubtotalVnd: record.combosSubtotalVnd,
    totalVnd: record.totalVnd,
    holdExpiresAtIso: record.holdExpiresAt.toISOString(),
    confirmedAtIso: record.confirmedAt?.toISOString() ?? null,
    cancelledAtIso: record.cancelledAt?.toISOString() ?? null,
    expiredAtIso: record.expiredAt?.toISOString() ?? null,
    serverNowIso: record.serverNow.toISOString(),
    createdAtIso: record.createdAt.toISOString(),
    paymentTransactionRef: record.paymentTransactionRef,
    customer: {
      name: visibility === 'full' ? record.customerName : null,
      email: visibility === 'full' ? record.customerEmail : null,
      phone: visibility === 'full' ? record.customerPhone : null,
      nameMasked: maskFullName(record.customerName),
      emailMasked: maskEmail(record.customerEmail),
      phoneMasked: maskPhone(record.customerPhone),
    },
    ticket: record.ticket ? { ...record.ticket } : null,
    tickets:
      record.tickets ??
      (record.ticket
        ? [{ ...record.ticket, seatCode: record.seats[0]?.seatCode ?? '' }]
        : []),
    refundStatus: record.refundStatus ?? 'none',
    refundAmountVnd: record.refundAmountVnd ?? 0,
    statusHistory: record.statusHistory.map((h) => ({ ...h })),
  };
}

export function isDirectBookingOwner(
  booking: BookingDetailRecord,
  context: BookingRequestContext,
): boolean {
  return isBookingContextOwner(booking, context);
}

export async function resolveStaffShowtime(
  showtimeId: string,
  auth: AuthenticatedUser | null,
  layoutProvider: SeatLayoutProvider,
  database?: Knex,
): Promise<StaffShowtimeScope> {
  if (!auth)
    throw new BookingsError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập.');
  if (!['admin', 'staff', 'manager'].includes(auth.role)) {
    throw new BookingsError(403, 'FORBIDDEN', 'Bạn không có quyền soát vé.');
  }

  let scope: StaffShowtimeScope | null = null;
  try {
    const provided = await layoutProvider.getShowtimeLayout(showtimeId);
    if (provided) {
      scope = {
        showtimeId: provided.layout.showtimeId,
        cinemaId: provided.layout.cinemaId,
      };
    }
  } catch (err) {
    if (
      !database ||
      !(err instanceof BookingsError) ||
      err.code !== 'UPSTREAM_CINEMAS_UNAVAILABLE'
    ) {
      throw err;
    }
  }

  if (!scope && database) {
    scope = await findStaffShowtimeScope(database, showtimeId);
  }

  if (!scope)
    throw new BookingsError(
      404,
      'SHOWTIME_NOT_FOUND',
      'Không tìm thấy suất chiếu.',
    );
  if (!hasStaffCinemaScope(auth, scope.cinemaId)) {
    throw new BookingsError(
      403,
      'FORBIDDEN',
      'Bạn không được phân công tại rạp của suất chiếu này.',
    );
  }
  return scope;
}

export function resolveBookingVisibility(
  booking: BookingDetailRecord,
  cinemaId: string,
  context: BookingRequestContext,
): BookingVisibilityDto {
  if (isDirectBookingOwner(booking, context)) {
    return 'full';
  }
  if (context.lookupBookingIds.includes(booking.id)) {
    return 'masked';
  }
  if (context.auth) {
    if (context.auth.role === 'admin') {
      return 'masked';
    }
    if (
      (context.auth.role === 'manager' || context.auth.role === 'staff') &&
      context.auth.cinemaIds.includes(cinemaId)
    ) {
      return 'masked';
    }
    throw new BookingsError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền truy cập đơn đặt chỗ này.',
    );
  }
  if (context.guestSessionHash || context.lookupBookingIds.length > 0) {
    throw new BookingsError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền truy cập đơn đặt chỗ này.',
    );
  }
  throw new BookingsError(
    401,
    'UNAUTHORIZED',
    'Vui lòng đăng nhập hoặc tra cứu vé để xem đơn đặt chỗ này.',
  );
}

export async function resolveBookingShowtime(
  record: BookingDetailRecord,
  repository: BookingsRepository,
  layoutProvider: SeatLayoutProvider,
): Promise<BookingShowtimeSnapshot> {
  try {
    const provided = await layoutProvider.getShowtimeLayout(record.showtimeId);
    if (provided) {
      return toShowtimeSnapshot(provided.layout);
    }
  } catch (err) {
    if (
      !(err instanceof BookingsError) ||
      err.code !== 'UPSTREAM_CINEMAS_UNAVAILABLE' ||
      (!record.showtimeSnapshot && !repository.findHistoricalShowtimeSnapshot)
    ) {
      throw err;
    }
  }

  if (record.showtimeSnapshot) {
    return record.showtimeSnapshot;
  }

  if (repository.findHistoricalShowtimeSnapshot) {
    const historical = await repository.findHistoricalShowtimeSnapshot(
      record.showtimeId,
    );
    if (historical) {
      return historical;
    }
  }

  throw new BookingsError(
    404,
    'SHOWTIME_NOT_FOUND',
    `Không tìm thấy suất chiếu "${record.showtimeId}".`,
  );
}
