import type {
  AudienceTicketDto,
  StaffBookingListQuery,
  StaffShowtimeDto,
  TicketValidationResponse,
} from '@skycinema/contracts';
import type { Knex } from 'knex';
import type { AuthenticatedUser } from '../auth/types';
import { BookingsError } from './bookings.errors';
import { resolveStaffShowtime } from './booking-helpers';
import {
  listStaffBookings,
  getTicketForValidation,
  listAudienceTickets,
  listStaffShowtimes,
} from './booking-audience.repository';
import type { SeatLayoutProvider } from './seat-layout-provider';

export class BookingAudienceService {
  constructor(
    private readonly database: Knex,
    private readonly layoutProvider: SeatLayoutProvider,
  ) {}

  getStaffShowtimes(
    auth: AuthenticatedUser | null,
  ): Promise<StaffShowtimeDto[]> {
    return listStaffShowtimes(this.database, auth);
  }

  async getStaffBookings(
    filters: StaffBookingListQuery,
    auth: AuthenticatedUser | null,
  ) {
    if (!auth || !['admin', 'manager', 'staff'].includes(auth.role)) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền xem danh sách đặt chỗ.',
      );
    }
    if (
      filters.cinemaId &&
      auth.role !== 'admin' &&
      !auth.cinemaIds.includes(filters.cinemaId)
    ) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không được phân công tại rạp này.',
      );
    }
    return listStaffBookings(this.database, auth, filters);
  }

  async getAudience(
    showtimeId: string,
    auth: AuthenticatedUser | null,
  ): Promise<AudienceTicketDto[]> {
    await resolveStaffShowtime(
      showtimeId,
      auth,
      this.layoutProvider,
      this.database,
    );
    return listAudienceTickets(this.database, showtimeId);
  }

  async validateTicket(
    showtimeId: string,
    ticketCode: string,
    auth: AuthenticatedUser | null,
  ): Promise<TicketValidationResponse['data']> {
    const showtime = await resolveStaffShowtime(
      showtimeId,
      auth,
      this.layoutProvider,
      this.database,
    );
    const ticket = await getTicketForValidation(
      this.database,
      ticketCode.trim(),
    );
    if (!ticket)
      return { valid: false, reasonCode: 'TICKET_NOT_FOUND', ticket: null };

    if (ticket.cinemaId !== showtime.cinemaId) {
      return { valid: false, reasonCode: 'WRONG_CINEMA', ticket: null };
    }

    const preview = {
      ticketCode: ticket.ticketCode,
      bookingCode: ticket.bookingCode,
      customerName: ticket.customerName,
      seatCodes: ticket.seatCodes,
      ticketStatus: ticket.ticketStatus as AudienceTicketDto['ticketStatus'],
    };
    if (ticket.bookingStatus !== 'confirmed') {
      return {
        valid: false,
        reasonCode: 'PAYMENT_NOT_CONFIRMED',
        ticket: preview,
      };
    }
    if (ticket.ticketStatus === 'voided') {
      return { valid: false, reasonCode: 'TICKET_VOIDED', ticket: preview };
    }
    if (ticket.ticketStatus === 'used' || ticket.checkedInAt) {
      return { valid: false, reasonCode: 'ALREADY_USED', ticket: preview };
    }
    if (ticket.ticketStatus !== 'valid') {
      return { valid: false, reasonCode: 'TICKET_INVALID', ticket: preview };
    }
    if (ticket.showtimeId !== showtimeId) {
      return { valid: false, reasonCode: 'WRONG_SHOWTIME', ticket: preview };
    }
    return { valid: true, reasonCode: null, ticket: preview };
  }
}
