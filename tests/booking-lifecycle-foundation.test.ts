import { describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import {
  paidBookingFixture,
  staffCinemaScopeFixture,
  createMailpitMessageFixture,
} from './helpers/booking-lifecycle-test-helper';
import {
  BOOKING_LIFECYCLE_SEATS,
  createTicketQrEnvelope,
} from './helpers/ticket-lifecycle-fixtures';
import { hasStaffCinemaScope } from '../services/core/src/modules/auth/middleware';
import {
  isBookingContextOwner,
  type BookingRequestContext,
} from '../services/core/src/modules/bookings/guest-session';
import { BookingsError } from '../services/core/src/modules/bookings/bookings.errors';
import { resolveStaffShowtime } from '../services/core/src/modules/bookings/booking-helpers';
import {
  SeededSeatLayoutProvider,
  type SeatLayoutProvider,
} from '../services/core/src/modules/bookings/seat-layout-provider';

describe('booking lifecycle shared fixtures', () => {
  it('creates three separately identifiable admissions and preserves the legacy first ticket', () => {
    const booking = paidBookingFixture();
    expect(booking.status).toBe('confirmed');
    expect(booking.tickets).toHaveLength(3);
    expect(
      new Set(booking.tickets!.map((ticket) => ticket.qrPayload)).size,
    ).toBe(3);
    for (const ticket of booking.tickets!) {
      expect(ticket.qrPayload).toBe(
        createTicketQrEnvelope({
          bookingCode: booking.bookingCode,
          ticketCode: ticket.ticketCode,
        }),
      );
    }
    expect(booking.ticket).toEqual(booking.tickets![0]);
    expect(
      BOOKING_LIFECYCLE_SEATS.couple.reduce(
        (sum, seat) => sum + seat.seatCount,
        0,
      ),
    ).toBe(2);
    expect(createMailpitMessageFixture().To[0].Address).toBe(
      booking.customer.email,
    );
  });
});

describe('booking lifecycle ownership and cinema scope', () => {
  const owner = { userId: 'customer-1', guestSessionHash: 'guest-1' };
  const context = (
    patch: Partial<BookingRequestContext> = {},
  ): BookingRequestContext => ({
    auth: null,
    guestSessionHash: null,
    lookupBookingIds: ['booking-1'],
    primaryActor: null,
    ...patch,
  });

  it('accepts only original user/guest ownership, not lookup or admin read access', () => {
    expect(isBookingContextOwner(owner, context())).toBe(false);
    expect(
      isBookingContextOwner(owner, context({ guestSessionHash: 'guest-1' })),
    ).toBe(true);
    expect(
      isBookingContextOwner(
        owner,
        context({
          auth: { userId: 'customer-1', role: 'customer', cinemaIds: [] },
        }),
      ),
    ).toBe(true);
    expect(
      isBookingContextOwner(
        owner,
        context({ auth: { userId: 'admin-1', role: 'admin', cinemaIds: [] } }),
      ),
    ).toBe(false);
  });

  it('requires staff role and server-resolved cinema membership, except admin', () => {
    const staff = staffCinemaScopeFixture(['cinema-1']);
    expect(hasStaffCinemaScope(staff, 'cinema-1')).toBe(true);
    expect(hasStaffCinemaScope(staff, 'cinema-2')).toBe(false);
    expect(
      hasStaffCinemaScope({ ...staff, role: 'customer' }, 'cinema-1'),
    ).toBe(false);
    expect(
      hasStaffCinemaScope(
        { ...staff, role: 'admin', cinemaIds: [] },
        'cinema-2',
      ),
    ).toBe(true);
    expect(hasStaffCinemaScope(null, 'cinema-1')).toBe(false);
  });

  it('resolves the showtime cinema before applying staff scope', async () => {
    const provider = new SeededSeatLayoutProvider();
    const provided = await provider.getShowtimeLayout('demo-showtime-01');
    const staff = staffCinemaScopeFixture([provided!.layout.cinemaId]);
    await expect(
      resolveStaffShowtime('demo-showtime-01', staff, provider),
    ).resolves.toMatchObject({ cinemaId: provided!.layout.cinemaId });
    await expect(
      resolveStaffShowtime(
        'demo-showtime-01',
        { ...staff, cinemaIds: ['forged-cinema'] },
        provider,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
    await expect(
      resolveStaffShowtime('missing', staff, provider),
    ).rejects.toMatchObject({ code: 'SHOWTIME_NOT_FOUND', status: 404 });
    const getLayout = vi.spyOn(provider, 'getShowtimeLayout');
    getLayout.mockClear();
    await expect(
      resolveStaffShowtime('demo-showtime-01', null, provider),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    expect(getLayout).not.toHaveBeenCalled();
  });

  function fakeShowtimeDatabase(
    row: { showtimeId: string; cinemaId: string } | null,
  ) {
    const whereInCalls: Array<[string, unknown[]]> = [];
    const builder = {
      join: vi.fn(function (this: unknown) {
        return this;
      }),
      where: vi.fn(function (this: unknown) {
        return this;
      }),
      whereIn: vi.fn(function (
        this: unknown,
        column: string,
        values: unknown[],
      ) {
        whereInCalls.push([column, values]);
        return this;
      }),
      first: vi.fn(async () => row),
    };
    const databaseMock = vi.fn(() => builder);
    return {
      database: databaseMock as unknown as Knex,
      databaseMock,
      whereInCalls,
    };
  }

  it('falls back to the Core DB when staff layout lookup returns null', async () => {
    const showtimeId = '11111111-1111-4111-8111-111111111111';
    const { database, whereInCalls } = fakeShowtimeDatabase({
      showtimeId,
      cinemaId: 'cinema-1',
    });
    const provider: SeatLayoutProvider = {
      getShowtimeLayout: vi.fn(async () => null),
    };
    const staff = staffCinemaScopeFixture(['cinema-1']);

    await expect(
      resolveStaffShowtime(showtimeId, staff, provider, database),
    ).resolves.toEqual({ showtimeId, cinemaId: 'cinema-1' });
    expect(whereInCalls).toEqual([
      ['s.status', ['on_sale', 'started', 'completed']],
    ]);
  });

  it('enforces staff cinema scope on the DB fallback', async () => {
    const showtimeId = '22222222-2222-4222-8222-222222222222';
    const { database } = fakeShowtimeDatabase({
      showtimeId,
      cinemaId: 'cinema-2',
    });
    const provider: SeatLayoutProvider = {
      getShowtimeLayout: vi.fn(async () => null),
    };
    await expect(
      resolveStaffShowtime(
        showtimeId,
        staffCinemaScopeFixture(['cinema-1']),
        provider,
        database,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('rejects missing or non-billable showtimes with 404 and guards non-UUID ids', async () => {
    const showtimeId = '33333333-3333-4333-8333-333333333333';
    const { database } = fakeShowtimeDatabase(null);
    const provider: SeatLayoutProvider = {
      getShowtimeLayout: vi.fn(async () => null),
    };
    const staff = staffCinemaScopeFixture(['cinema-1']);

    await expect(
      resolveStaffShowtime(showtimeId, staff, provider, database),
    ).rejects.toMatchObject({ code: 'SHOWTIME_NOT_FOUND', status: 404 });

    const { database: skippedDatabase, databaseMock } =
      fakeShowtimeDatabase(null);
    await expect(
      resolveStaffShowtime('not-a-uuid', staff, provider, skippedDatabase),
    ).rejects.toMatchObject({ code: 'SHOWTIME_NOT_FOUND', status: 404 });
    expect(databaseMock).not.toHaveBeenCalled();
  });

  it('recovers from upstream cinemas outage through the Core DB fallback', async () => {
    const showtimeId = '44444444-4444-4444-8444-444444444444';
    const { database } = fakeShowtimeDatabase({
      showtimeId,
      cinemaId: 'cinema-1',
    });
    const provider: SeatLayoutProvider = {
      getShowtimeLayout: vi.fn(async () => {
        throw new BookingsError(
          503,
          'UPSTREAM_CINEMAS_UNAVAILABLE',
          'Cinemas service unavailable',
        );
      }),
    };
    await expect(
      resolveStaffShowtime(
        showtimeId,
        staffCinemaScopeFixture(['cinema-1']),
        provider,
        database,
      ),
    ).resolves.toEqual({ showtimeId, cinemaId: 'cinema-1' });
  });
});
