import { describe, it, expect } from 'vitest';
import {
  calculateCheckoutTotalVnd,
  calculateCombosSubtotalVnd,
  canCancelBooking,
  maskEmail,
  maskFullName,
  validateTicketForCheckIn,
  type BookingRecord,
  type ComboItem,
} from '../apps/web/src/features/bookings/bookings-logic';

const sampleCombos: ComboItem[] = [
  {
    id: 'c1',
    name: 'Combo Đôi Sky',
    description: '1 Bắp + 2 Nước',
    priceVnd: 145_000,
    quantity: 1,
  },
  {
    id: 'c2',
    name: 'Nước suối',
    description: '500ml',
    priceVnd: 25_000,
    quantity: 2,
  },
];

const baseBooking: BookingRecord = {
  bookingId: 'b1',
  bookingCode: 'SKC-20261220-8F2K',
  ticketCode: 'TK-9A4F-7C2E',
  showtimeId: 'showtime-1',
  movieTitle: 'Đào, Phở và Piano',
  ageRating: 'T13',
  formatLabel: '2D Phụ đề',
  cinemaId: 'cinema-1',
  cinemaName: 'SkyCinema Nguyễn Trãi',
  roomName: 'Phòng 03',
  startsAtIso: '2026-12-20T19:30:00+07:00',
  customerNameMasked: 'Nguyễn *** Thái',
  customerEmailMasked: 'kh***@example.com',
  customerEmailNormalized: 'khachhang@example.com',
  seats: [{ code: 'E5', type: 'vip', priceVnd: 95_000, seatCount: 1 }],
  combos: [],
  seatsSubtotalVnd: 95_000,
  combosSubtotalVnd: 0,
  totalVnd: 95_000,
  status: 'confirmed',
  checkInStatus: 'not_checked_in',
  checkedInAtIso: null,
  checkedInBy: null,
  holdExpiresAtIso: null,
  createdAtIso: '2026-12-19T10:00:00+07:00',
  statusHistory: [],
  demoMode: true,
};

describe('bookings business logic', () => {
  it('calculates combo subtotal and checkout total accurately', () => {
    expect(calculateCombosSubtotalVnd(sampleCombos)).toBe(195_000);
    expect(calculateCheckoutTotalVnd(400_000, sampleCombos)).toBe(595_000);
  });

  it('allows cancelling confirmed booking >= 60 minutes before showtime with full refund', () => {
    const sixtyOneMinBefore = Date.parse('2026-12-20T18:29:00+07:00');
    const result = canCancelBooking(baseBooking, sixtyOneMinBefore);
    expect(result).toEqual({ allowed: true, isPaidRefund: true });
  });

  it('blocks cancelling confirmed booking < 60 minutes before showtime', () => {
    const fiftyNineMinBefore = Date.parse('2026-12-20T18:31:00+07:00');
    const result = canCancelBooking(baseBooking, fiftyNineMinBefore);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('60 phút');
  });

  it('blocks cancelling a ticket that is already checked in', () => {
    const earlyTime = Date.parse('2026-12-20T12:00:00+07:00');
    const result = canCancelBooking(
      { ...baseBooking, checkInStatus: 'checked_in' },
      earlyTime,
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('đã check-in');
  });

  it('allows cancelling unpaid pending_payment booking without refund', () => {
    const result = canCancelBooking(
      { ...baseBooking, status: 'pending_payment' },
      Date.parse('2026-12-20T19:20:00+07:00'),
    );
    expect(result).toEqual({ allowed: true, isPaidRefund: false });
  });

  it('masks customer email and full name for guest lookup and admin views', () => {
    expect(maskEmail('khachhang@example.com')).toBe('kh***@example.com');
    expect(maskFullName('Nguyễn Anh Thái')).toBe('Nguyễn *** Thái');
  });

  it('validates a valid ticket and rejects used, wrong-showtime, wrong-cinema, or missing tickets', () => {
    const usedBooking: BookingRecord = {
      ...baseBooking,
      bookingId: 'b-used',
      ticketCode: 'TK-USED',
      checkInStatus: 'checked_in',
      checkedInBy: 'Quầy 01',
    };
    const wrongShowtime: BookingRecord = {
      ...baseBooking,
      bookingId: 'b-st',
      ticketCode: 'TK-ST',
      showtimeId: 'showtime-2',
    };
    const wrongCinema: BookingRecord = {
      ...baseBooking,
      bookingId: 'b-cn',
      ticketCode: 'TK-CN',
      cinemaId: 'cinema-2',
      cinemaName: 'SkyCinema Quận 1',
    };
    const cancelledBooking: BookingRecord = {
      ...baseBooking,
      bookingId: 'b-can',
      ticketCode: 'TK-CAN',
      status: 'cancelled',
    };
    const pool = [
      baseBooking,
      usedBooking,
      wrongShowtime,
      wrongCinema,
      cancelledBooking,
    ];

    expect(
      validateTicketForCheckIn(pool, 'tk-9a4f-7c2e', 'showtime-1', 'cinema-1')
        .ok,
    ).toBe(true);

    const usedRes = validateTicketForCheckIn(
      pool,
      'TK-USED',
      'showtime-1',
      'cinema-1',
    );
    expect(usedRes.ok).toBe(false);
    if (!usedRes.ok) expect(usedRes.reason).toBe('ALREADY_USED');

    const stRes = validateTicketForCheckIn(
      pool,
      'TK-ST',
      'showtime-1',
      'cinema-1',
    );
    expect(stRes.ok).toBe(false);
    if (!stRes.ok) expect(stRes.reason).toBe('WRONG_SHOWTIME');

    const cnRes = validateTicketForCheckIn(
      pool,
      'TK-CN',
      'showtime-1',
      'cinema-1',
    );
    expect(cnRes.ok).toBe(false);
    if (!cnRes.ok) expect(cnRes.reason).toBe('WRONG_CINEMA');

    const canRes = validateTicketForCheckIn(
      pool,
      'TK-CAN',
      'showtime-1',
      'cinema-1',
    );
    expect(canRes.ok).toBe(false);
    if (!canRes.ok) expect(canRes.reason).toBe('NOT_CONFIRMED');

    const missRes = validateTicketForCheckIn(
      pool,
      'TK-NONE',
      'showtime-1',
      'cinema-1',
    );
    expect(missRes.ok).toBe(false);
    if (!missRes.ok) expect(missRes.reason).toBe('NOT_FOUND');
  });
});
