import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import { cancelBookingAtomic } from '../services/core/src/modules/bookings/booking-cancellation.repository';
import { BookingCancellationService } from '../services/core/src/modules/bookings/booking-cancellation.service';

function database(options: { checkedIn?: boolean; status?: string } = {}) {
  const updates: Array<{ table: string; values: unknown }> = [];
  const inserts: Array<{ table: string; values: unknown }> = [];
  const booking = {
    id: 'booking-1',
    booking_code: 'SKY-BOOKING-1',
    customer_email: 'customer@example.com',
    status: options.status ?? 'confirmed',
    total_vnd: 300000,
    payment_transaction_ref: 'payment-1',
    refund_status: 'none',
    refund_id: null,
  };
  const trx = Object.assign(
    (table: string) => {
      const query = {
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        forUpdate: vi.fn().mockReturnThis(),
        first: vi.fn(async () =>
          table === 'bookings'
            ? booking
            : table === 'check_ins' && options.checkedIn
              ? { id: 'check-in-1' }
              : undefined,
        ),
        update: vi.fn(async (values: unknown) => {
          updates.push({ table, values });
          return table === 'booking_seats'
            ? [{ showtime_id: 'show-1', seat_id: 'A1' }]
            : 1;
        }),
        insert: vi.fn((values: unknown) => {
          inserts.push({ table, values });
          return Object.assign(Promise.resolve([1]), {
            onConflict: vi.fn(() => ({
              ignore: vi.fn(async () => [1]),
            })),
          });
        }),
      };
      return query;
    },
    {
      raw: vi.fn(async () => ({
        rows: [{ server_now: new Date('2026-12-22T10:00:00.000Z') }],
      })),
    },
  );
  const db = Object.assign(trx, {
    transaction: (callback: (transaction: typeof trx) => Promise<unknown>) =>
      callback(trx),
  }) as unknown as Knex;
  return { db, updates, inserts };
}

describe('atomic booking cancellation', () => {
  it('releases seats, voids tickets and records one pending full refund', async () => {
    const { db, updates, inserts } = database();
    const result = await cancelBookingAtomic(db, {
      bookingId: 'booking-1',
      showtimeStartsAt: new Date('2026-12-22T12:00:00.000Z'),
      actor: { type: 'user', id: 'customer-1' },
    });

    expect(result).toMatchObject({
      bookingId: 'booking-1',
      bookingStatus: 'cancelled',
      refundStatus: 'pending',
      refundAmountVnd: 300000,
      paymentTransactionRef: 'payment-1',
      releasedSeats: { showtimeId: 'show-1', seatIds: ['A1'] },
    });
    expect(updates).toEqual([
      expect.objectContaining({
        table: 'bookings',
        values: expect.objectContaining({
          status: 'cancelled',
          refund_status: 'pending',
        }),
      }),
      expect.objectContaining({
        table: 'booking_seats',
        values: { is_active: false },
      }),
      expect.objectContaining({
        table: 'tickets',
        values: expect.objectContaining({ status: 'voided' }),
      }),
    ]);
    expect(inserts).toHaveLength(3);
    expect(inserts[0]).toMatchObject({
      table: 'booking_status_history',
      values: {
        from_status: 'confirmed',
        to_status: 'cancelled',
        actor_id: 'customer-1',
      },
    });
    expect(inserts[1]).toMatchObject({
      table: 'core_refund_jobs',
      values: {
        booking_id: 'booking-1',
        payment_transaction_id: 'payment-1',
        amount_vnd: 300000,
        reason: 'booking_cancelled',
      },
    });
    expect(inserts[2]).toMatchObject({
      table: 'core_notification_outbox',
      values: {
        idempotency_key: 'booking_cancelled:booking-1',
        template_key: 'booking_cancelled',
        recipient_email: 'customer@example.com',
        reference_type: 'booking',
        reference_id: 'booking-1',
        status: 'pending',
      },
    });
    expect(
      JSON.parse(String((inserts[2]!.values as { payload: string }).payload)),
    ).toEqual({
      bookingCode: 'SKY-BOOKING-1',
      refundAmountVnd: 300000,
      refundStatus: 'pending',
    });
  });

  it('cancels pending_payment booking immediately with refundStatus none and frees seats without refund outbox', async () => {
    const { db, updates, inserts } = database({ status: 'pending_payment' });
    const result = await cancelBookingAtomic(db, {
      bookingId: 'booking-1',
      showtimeStartsAt: new Date('2026-12-22T10:10:00.000Z'),
      actor: { type: 'user', id: 'customer-1' },
    });

    expect(result).toMatchObject({
      bookingId: 'booking-1',
      bookingStatus: 'cancelled',
      refundStatus: 'none',
      refundAmountVnd: 0,
      refundId: null,
      releasedSeats: { showtimeId: 'show-1', seatIds: ['A1'] },
    });
    expect(updates).toEqual([
      expect.objectContaining({
        table: 'bookings',
        values: expect.objectContaining({
          status: 'cancelled',
          refund_status: 'none',
        }),
      }),
      expect.objectContaining({
        table: 'booking_seats',
        values: { is_active: false },
      }),
    ]);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({
      table: 'booking_status_history',
      values: {
        from_status: 'pending_payment',
        to_status: 'cancelled',
        actor_id: 'customer-1',
      },
    });
  });

  it('rejects cancellation inside the 60-minute cutoff and after any check-in', async () => {
    await expect(
      cancelBookingAtomic(database().db, {
        bookingId: 'booking-1',
        showtimeStartsAt: new Date('2026-12-22T10:59:59.999Z'),
        actor: { type: 'guest', id: 'guest-hash' },
      }),
    ).rejects.toMatchObject({ code: 'CANCELLATION_CUTOFF' });

    await expect(
      cancelBookingAtomic(database({ checkedIn: true }).db, {
        bookingId: 'booking-1',
        showtimeStartsAt: new Date('2026-12-22T12:00:00.000Z'),
        actor: { type: 'user', id: 'customer-1' },
      }),
    ).rejects.toMatchObject({ code: 'BOOKING_ALREADY_CHECKED_IN' });
  });
});

describe('BookingCancellationService RBAC and refund fallback', () => {
  function makeBooking(overrides: Record<string, unknown> = {}) {
    return {
      id: 'booking-1',
      bookingCode: 'SKY-BOOKING-1',
      showtimeId: 'show-1',
      showtimeSnapshot: {
        showtimeId: 'show-1',
        movieId: 'movie-1',
        movieTitle: 'Movie',
        ageRating: 'P',
        formatLabel: '2D',
        cinemaId: 'cinema-b',
        cinemaName: 'Cinema B',
        roomName: 'Room 1',
        startsAtIso: '2099-12-22T12:00:00.000Z',
      },
      userId: 'customer-1',
      guestSessionHash: null,
      customerName: 'Customer',
      customerEmail: 'customer@example.com',
      customerPhone: '0900000000',
      seatsSubtotalVnd: 250_000,
      combosSubtotalVnd: 0,
      totalVnd: 250_000,
      status: 'confirmed',
      holdExpiresAt: new Date('2099-12-22T10:00:00.000Z'),
      confirmedAt: new Date('2026-12-22T09:00:00.000Z'),
      cancelledAt: null,
      expiredAt: null,
      createdAt: new Date('2026-12-22T09:00:00.000Z'),
      serverNow: new Date('2026-12-22T10:00:00.000Z'),
      paymentTransactionRef: 'tx-1',
      seats: [],
      combos: [],
      ticket: null,
      refundStatus: 'none',
      refundAmountVnd: 0,
      statusHistory: [],
      ...overrides,
    };
  }

  function makeService(booking: ReturnType<typeof makeBooking>) {
    const { db, inserts } = database();
    const repository = {
      findBookingByIdOrCode: vi.fn().mockResolvedValue(booking),
    };
    const layoutProvider = {
      getShowtimeLayout: vi.fn().mockResolvedValue({
        layout: booking.showtimeSnapshot,
        source: 'cinemas_api',
      }),
    };
    const paymentServiceClient = {
      refundTransaction: vi.fn().mockResolvedValue({
        data: { refundId: 'ref-1', status: 'succeeded' },
      }),
    };
    const service = new BookingCancellationService(
      db,
      repository as never,
      layoutProvider as never,
      paymentServiceClient as never,
      'secret',
    );
    return { service, paymentServiceClient, inserts };
  }

  it('blocks a manager from cancelling or retrying refund outside assigned cinemas', async () => {
    const managerCtx = {
      auth: {
        userId: 'mgr-1',
        role: 'manager' as const,
        cinemaIds: ['cinema-a'],
      },
      guestSessionHash: null,
      lookupBookingIds: [],
      primaryActor: null,
    };
    const { service } = makeService(makeBooking());
    await expect(
      service.cancelBooking('booking-1', managerCtx, { allowStaff: true }),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

    const cancelledService = makeService(
      makeBooking({ status: 'cancelled', refundStatus: 'failed' }),
    );
    await expect(
      cancelledService.service.retryRefund('booking-1', managerCtx, {
        allowStaff: true,
      }),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('records staff actor metadata on manager cancel and falls back refundAmountVnd=0 to totalVnd on retry', async () => {
    const managerCtx = {
      auth: {
        userId: 'mgr-1',
        role: 'manager' as const,
        cinemaIds: ['cinema-b'],
      },
      guestSessionHash: null,
      lookupBookingIds: [],
      primaryActor: null,
    };
    const cancelCase = makeService(makeBooking());
    await cancelCase.service.cancelBooking('booking-1', managerCtx, {
      allowStaff: true,
    });
    expect(cancelCase.inserts[0]).toMatchObject({
      table: 'booking_status_history',
      values: expect.objectContaining({
        actor_type: 'staff',
        actor_id: 'mgr-1',
        reason: 'Nhân viên quản lý hủy đơn đã thanh toán',
      }),
    });

    const retryCase = makeService(
      makeBooking({
        status: 'cancelled',
        refundStatus: 'failed',
        refundAmountVnd: 0,
        totalVnd: 250_000,
      }),
    );
    await retryCase.service.retryRefund('booking-1', managerCtx, {
      allowStaff: true,
    });
    expect(
      retryCase.paymentServiceClient.refundTransaction,
    ).toHaveBeenCalledWith(
      'tx-1',
      { reason: 'booking_cancelled', amountVnd: 250_000 },
      expect.any(String),
    );
  });

  it('rejects retryRefund for unpaid cancelled bookings with refundStatus none', async () => {
    const userCtx = {
      auth: { userId: 'customer-1', role: 'user' as const, cinemaIds: [] },
      guestSessionHash: null,
      lookupBookingIds: [],
      primaryActor: null,
    };
    const { service, paymentServiceClient } = makeService(
      makeBooking({ status: 'cancelled', refundStatus: 'none' }),
    );
    await expect(
      service.retryRefund('booking-1', userCtx),
    ).rejects.toMatchObject({ status: 409, code: 'CANCELLATION_NOT_ALLOWED' });
    expect(paymentServiceClient.refundTransaction).not.toHaveBeenCalled();
  });
});
