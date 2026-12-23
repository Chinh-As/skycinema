import type {
  CheckInResponse,
  TicketValidationResponse,
} from '@skycinema/contracts';
import type { Knex } from 'knex';
import type { AuthenticatedUser } from '../auth/types';
import { resolveStaffShowtime } from './booking-helpers';
import { confirmTicketCheckInAtomic } from './booking-checkin.repository';
import type { SeatLayoutProvider } from './seat-layout-provider';
import { BookingAudienceService } from './booking-audience.service';

export class BookingCheckInService {
  private readonly audience: BookingAudienceService;

  constructor(
    private readonly database: Knex,
    private readonly layoutProvider: SeatLayoutProvider,
  ) {
    this.audience = new BookingAudienceService(database, layoutProvider);
  }

  validateTicket(
    showtimeId: string,
    ticketCode: string,
    auth: AuthenticatedUser | null,
  ): Promise<TicketValidationResponse['data']> {
    return this.audience.validateTicket(showtimeId, ticketCode, auth);
  }

  async confirmCheckIn(
    showtimeId: string,
    ticketCode: string,
    auth: AuthenticatedUser | null,
  ): Promise<CheckInResponse['data']> {
    const showtime = await resolveStaffShowtime(
      showtimeId,
      auth,
      this.layoutProvider,
      this.database,
    );
    return confirmTicketCheckInAtomic(this.database, {
      ticketCode,
      showtimeId,
      cinemaId: showtime.cinemaId,
      staffId: auth!.userId,
    });
  }
}
