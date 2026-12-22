import { describe, expect, it, vi } from 'vitest';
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
import { resolveStaffShowtime } from '../services/core/src/modules/bookings/booking-helpers';
import { SeededSeatLayoutProvider } from '../services/core/src/modules/bookings/seat-layout-provider';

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
});
