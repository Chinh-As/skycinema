import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildAdminAudienceSummary,
  calculateCheckoutTotalVnd,
  calculateCombosSubtotalVnd,
  canCancelBooking,
  clearLiveHoldHandoff,
  isLiveHoldExpired,
  mapBookingDetailToRecord,
  maskEmail,
  maskFullName,
  readLiveHoldHandoff,
  recipientSchema,
  saveLiveHoldHandoff,
  validateTicketForCheckIn,
  type BookingRecord,
  type ComboItem,
  type LiveHoldCheckoutHandoff,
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

  describe('LiveHoldCheckoutHandoff & AdminAudience helpers', () => {
    beforeEach(() => {
      const store = new Map<string, string>();
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
          sessionStorage: {
            getItem: (key: string) => store.get(key) ?? null,
            setItem: (key: string, val: string) => {
              store.set(key, val);
            },
            removeItem: (key: string) => {
              store.delete(key);
            },
          },
        },
      });
    });

    it('persists, reads, clears, and checks expiry for LiveHoldCheckoutHandoff', () => {
      const handoff: LiveHoldCheckoutHandoff = {
        holdId: 'hold-uuid-01',
        showtimeId: 'demo-showtime-01',
        movieTitle: 'Đào, Phở và Piano',
        ageRating: 'T13',
        format: '2D Phụ đề',
        cinemaName: 'SkyCinema Nguyễn Trãi',
        roomName: 'Phòng 03',
        startsAtIso: '2026-12-20T19:30:00+07:00',
        seats: [
          { id: 'seat-E5', code: 'E5', seatType: 'VIP', priceVnd: 95_000 },
        ],
        ticketSubtotalVnd: 95_000,
        expiresAtIso: '2026-12-20T12:05:00.000Z',
        serverTimeOffsetMs: 2_000,
        source: 'live-hold',
      };

      saveLiveHoldHandoff(handoff);
      expect(readLiveHoldHandoff('hold-uuid-01')).toEqual(handoff);
      expect(readLiveHoldHandoff('other-hold')).toBeNull();

      const beforeExpiryMs = Date.parse('2026-12-20T12:04:50.000Z');
      expect(isLiveHoldExpired(handoff, beforeExpiryMs)).toBe(false);

      const atServerExpiryMs = Date.parse('2026-12-20T12:04:58.000Z');
      expect(isLiveHoldExpired(handoff, atServerExpiryMs)).toBe(true);

      clearLiveHoldHandoff('hold-uuid-01');
      expect(readLiveHoldHandoff('hold-uuid-01')).toBeNull();
    });

    it('builds AdminAudienceSummary with accurate attendance stats', () => {
      const checkedInBooking: BookingRecord = {
        ...baseBooking,
        bookingId: 'b2',
        bookingCode: 'SKC-20261220-2222',
        ticketCode: 'TK-CHECKED',
        checkInStatus: 'checked_in',
        checkedInAtIso: '2026-12-20T19:00:00+07:00',
      };
      const cancelledBooking: BookingRecord = {
        ...baseBooking,
        bookingId: 'b3',
        bookingCode: 'SKC-20261220-3333',
        ticketCode: null,
        status: 'cancelled',
      };

      const summary = buildAdminAudienceSummary('showtime-1', [
        baseBooking,
        checkedInBooking,
        cancelledBooking,
      ]);
      expect(summary).not.toBeNull();
      expect(summary?.totalTickets).toBe(2);
      expect(summary?.checkedInCount).toBe(1);
      expect(summary?.pendingCount).toBe(1);
      expect(summary?.checkInRatePercent).toBe(50);
      expect(summary?.attendees.map((a) => a.ticketCode)).toEqual([
        'TK-9A4F-7C2E',
        'TK-CHECKED',
      ]);
    });
  });

  describe('recipientSchema validation', () => {
    it('accepts valid Vietnamese recipient details with 0 or +84 phone prefix', () => {
      expect(
        recipientSchema.safeParse({
          fullName: 'Nguyễn Anh Thái',
          email: 'khachhang@skycinema.vn',
          phone: '0901234567',
        }).success,
      ).toBe(true);

      expect(
        recipientSchema.safeParse({
          fullName: '  Nguyễn Anh Thái  ',
          email: 'khachhang@skycinema.vn',
          phone: '+84901234567',
        }).success,
      ).toBe(true);
    });

    it('rejects empty name, invalid email, and malformed phone with Vietnamese errors', () => {
      const invalidName = recipientSchema.safeParse({
        fullName: 'A',
        email: 'khachhang@skycinema.vn',
        phone: '0901234567',
      });
      expect(invalidName.success).toBe(false);
      if (!invalidName.success) {
        expect(invalidName.error.issues[0]?.message).toContain(
          'tối thiểu 2 ký tự',
        );
      }

      const invalidEmail = recipientSchema.safeParse({
        fullName: 'Nguyễn Anh Thái',
        email: 'not-an-email',
        phone: '0901234567',
      });
      expect(invalidEmail.success).toBe(false);
      if (!invalidEmail.success) {
        expect(invalidEmail.error.issues[0]?.message).toContain('email');
      }

      const invalidPhone = recipientSchema.safeParse({
        fullName: 'Nguyễn Anh Thái',
        email: 'khachhang@skycinema.vn',
        phone: '12345',
      });
      expect(invalidPhone.success).toBe(false);
      if (!invalidPhone.success) {
        expect(invalidPhone.error.issues[0]?.message).toContain(
          'Số điện thoại',
        );
      }
    });

    it('maps live BookingDetailData to BookingRecord and checks live hold expiry', () => {
      const mapped = mapBookingDetailToRecord({
        id: '11111111-1111-4111-8111-111111111111',
        bookingCode: 'SKC-20261213-ABCD2345',
        status: 'confirmed',
        visibility: 'full',
        showtime: {
          showtimeId: 'demo-showtime-01',
          movieId: 'movie-1',
          movieTitle: 'Đào, Phở và Piano',
          ageRating: 'T13',
          formatLabel: '2D Phụ đề',
          cinemaId: 'cinema-nguyen-trai',
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 03',
          startsAtIso: '2026-12-20T19:30:00+07:00',
        },
        seats: [
          {
            seatId: 'seat-A1',
            seatCode: 'A1',
            seatType: 'standard',
            seatCount: 1,
            unitPriceVnd: 75_000,
          },
        ],
        combos: [
          {
            comboId: 'combo-solo',
            comboName: 'Combo Sky Solo',
            quantity: 2,
            unitPriceVnd: 79_000,
            lineTotalVnd: 158_000,
          },
        ],
        seatsSubtotalVnd: 75_000,
        combosSubtotalVnd: 158_000,
        totalVnd: 233_000,
        holdExpiresAtIso: '2026-12-13T15:05:00+07:00',
        confirmedAtIso: '2026-12-13T15:02:00+07:00',
        cancelledAtIso: null,
        expiredAtIso: null,
        serverNowIso: '2026-12-13T15:02:00+07:00',
        createdAtIso: '2026-12-13T15:01:00+07:00',
        paymentTransactionRef: 'tx-1',
        customer: {
          name: 'Nguyễn Văn An',
          email: 'an@skycinema.vn',
          phone: '0901234567',
          nameMasked: 'N*** V*** A***',
          emailMasked: 'an***@skycinema.vn',
          phoneMasked: '090***4567',
        },
        ticket: {
          ticketCode: 'TKT-1234567890AB',
          qrPayload: '{"v":1}',
          status: 'valid',
          issuedAtIso: '2026-12-13T15:02:00+07:00',
        },
        statusHistory: [
          {
            fromStatus: 'pending_payment',
            toStatus: 'confirmed',
            reason: 'Thanh toán thành công',
            actorType: 'payment_callback',
            createdAtIso: '2026-12-13T15:02:00+07:00',
          },
        ],
      });

      expect(mapped.demoMode).toBe(false);
      expect(mapped.ticketCode).toBe('TKT-1234567890AB');
      expect(mapped.totalVnd).toBe(233_000);
      expect(
        isLiveHoldExpired(
          {
            source: 'live-hold',
            holdId: 'h1',
            showtimeId: 's1',
            movieTitle: 'M',
            ageRating: 'P',
            format: '2D',
            cinemaName: 'C',
            roomName: 'R',
            startsAtIso: '2026-12-20T19:30:00+07:00',
            seats: [],
            ticketSubtotalVnd: 75_000,
            expiresAtIso: '2026-12-13T15:05:00.000Z',
            serverTimeOffsetMs: 0,
          },
          Date.parse('2026-12-13T15:05:01.000Z'),
        ),
      ).toBe(true);
    });
  });

  describe('SeatMap unavailable seat guard (Spec 007)', () => {
    it('blocks selecting an unavailable maintenance seat and returns Vietnamese label', async () => {
      const { toggleSeatSelection, seatStatusLabel } =
        await import('../apps/web/src/features/bookings/seat-map-logic');

      expect(seatStatusLabel('unavailable', false)).toBe('Không khả dụng');

      const result = toggleSeatSelection(
        [
          {
            id: 'seat-A1',
            code: 'A1',
            row: 'A',
            col: 1,
            type: 'standard',
            status: 'unavailable',
            priceVnd: 75_000,
            seatCount: 1,
          },
        ],
        [],
        'seat-A1',
      );
      expect(result.nextSelectedIds).toEqual([]);
      expect(result.error).toContain('không khả dụng');
    });
  });
});
