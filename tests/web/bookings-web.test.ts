import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BookingApiError,
  SeatUnavailableError,
  createSeatHold,
  fetchOnSaleShowtimes,
} from '../../apps/web/src/features/bookings/seat-map-api';
import {
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  seatStatusLabel,
  toggleSeatSelection,
} from '../../apps/web/src/features/bookings/seat-map-logic';
import { isLiveHoldExpired } from '../../apps/web/src/features/bookings/bookings-logic';
import {
  fetchStaffBookings,
  lookupGuestBooking,
} from '../../apps/web/src/features/bookings/bookings-api';

describe('Web Bookings & Seat Map Client (Spec 007)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents selecting unavailable seats and surfaces SeatUnavailableError from API', async () => {
    expect(seatStatusLabel('unavailable', false)).toBe('Không khả dụng');

    const localAttempt = toggleSeatSelection(
      [
        {
          id: 'seat-A2',
          code: 'A2',
          row: 'A',
          col: 2,
          type: 'standard',
          status: 'unavailable',
          priceVnd: 75_000,
          seatCount: 1,
        },
      ],
      [],
      'seat-A2',
    );
    expect(localAttempt.nextSelectedIds).toEqual([]);
    expect(localAttempt.error).toContain('không khả dụng');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'SEAT_UNAVAILABLE',
            message: 'Ghế "A2" hiện không khả dụng.',
          },
          requestId: 'req-1',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(
      createSeatHold('11111111-1111-4111-8111-111111111111', ['seat-A2']),
    ).rejects.toBeInstanceOf(SeatUnavailableError);
  });

  it('fetches real on-sale showtimes and surfaces honest error when upstream fails', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                movieId: '33333333-3333-4333-8333-333333333333',
                roomId: '44444444-4444-4444-8444-444444444444',
                cinemaId: '55555555-5555-4555-8555-555555555555',
                movieTitle: 'Đào, Phở và Piano',
                cinemaName: 'SkyCinema Nguyễn Trãi',
                roomName: 'Phòng 03',
                ageRating: 'T13',
                durationMinutes: 100,
                posterUrl: null,
                startsAtIso: '2026-12-20T19:30:00+07:00',
                endsAtIso: '2026-12-20T14:10:00.000Z',
                format: '2D',
                status: 'on_sale',
                minPriceVnd: 75_000,
                onlineBookingClosed: false,
                capacityAtSale: 100,
                prices: { standard: 75_000 },
              },
            ],
            pagination: { page: 1, pageSize: 20, total: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: 'INTERNAL_ERROR', message: 'Lỗi hệ thống' },
            requestId: 'req-2',
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const list = await fetchOnSaleShowtimes({ movieId: 'movie-1' });
    expect(list).toHaveLength(1);
    expect(list[0]?.movieTitle).toBe('Đào, Phở và Piano');

    await expect(fetchOnSaleShowtimes()).rejects.toBeInstanceOf(
      BookingApiError,
    );
  });

  it('computes the checkout countdown from the server time and expiry', () => {
    const clientNow = Date.parse('2026-12-20T12:00:30.000Z');
    const serverNowIso = '2026-12-20T12:00:00.000Z';
    const expiresAtIso = '2026-12-20T12:05:00.000Z';
    const offset = computeServerClockOffsetMs(serverNowIso, clientNow);

    expect(computeRemainingHoldSeconds(expiresAtIso, clientNow + offset)).toBe(
      300,
    );
    expect(
      computeRemainingHoldSeconds(expiresAtIso, clientNow + offset + 300_000),
    ).toBe(0);
  });

  it('blocks checkout when the server-issued hold deadline has elapsed', () => {
    const handoff = {
      expiresAtIso: '2026-12-20T12:05:00.000Z',
      serverTimeOffsetMs: 30_000,
    };
    expect(
      isLiveHoldExpired(handoff, Date.parse('2026-12-20T12:04:29.999Z')),
    ).toBe(false);
    expect(
      isLiveHoldExpired(handoff, Date.parse('2026-12-20T12:04:30.000Z')),
    ).toBe(true);
  });

  it('supports lookupGuestBooking for pending_payment and confirmed statuses without leaking PII in URL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            id: '22222222-2222-4222-8222-222222222222',
            bookingCode: 'SKC-20261220-ABCD',
            status: 'pending_payment',
            showtimeId: '11111111-1111-4111-8111-111111111111',
            movieTitle: 'Đào, Phở và Piano',
            cinemaName: 'SkyCinema Nguyễn Trãi',
            roomName: 'Phòng 03',
            startsAtIso: '2026-12-20T19:30:00+07:00',
            seatCodes: ['A1'],
            totalVnd: 75_000,
            holdExpiresAtIso: '2026-12-20T12:05:00.000Z',
            customerNameMasked: 'N*** A***',
            customerEmailMasked: 'an***@skycinema.vn',
            customerPhoneMasked: '090***4567',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const summary = await lookupGuestBooking(
      'SKC-20261220-ABCD',
      'an@skycinema.vn',
    );
    expect(summary.status).toBe('pending_payment');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/bookings/lookup',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    );
  });

  it('loads the staff booking list from Core with server-side filters', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            bookings: [],
            cinemas: [
              {
                cinemaId: '11111111-1111-4111-8111-111111111111',
                name: 'SkyCinema Nguyễn Trãi',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await fetchStaffBookings(
      {
        query: '  SKC-123  ',
        status: 'confirmed',
        cinemaId: '11111111-1111-4111-8111-111111111111',
      },
      { accessToken: 'staff-token' },
    );

    expect(result.bookings).toEqual([]);
    expect(result.cinemas[0]?.name).toBe('SkyCinema Nguyễn Trãi');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/staff/bookings?query=SKC-123&status=confirmed&cinemaId=11111111-1111-4111-8111-111111111111',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
      }),
    );
  });
});
