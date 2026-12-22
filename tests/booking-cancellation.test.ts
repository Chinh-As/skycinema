import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import { cancelBookingAtomic } from '../services/core/src/modules/bookings/booking-cancellation.repository';

function database(options: { checkedIn?: boolean } = {}) {
  const updates: Array<{ table: string; values: unknown }> = [];
  const inserts: Array<{ table: string; values: unknown }> = [];
  const booking = {
    id: 'booking-1',
    booking_code: 'SKY-BOOKING-1',
    status: 'confirmed',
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
        insert: vi.fn(async (values: unknown) => {
          inserts.push({ table, values });
          return [1];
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
  const db = {
    transaction: (callback: (transaction: typeof trx) => Promise<unknown>) =>
      callback(trx),
  } as unknown as Knex;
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
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({
      table: 'booking_status_history',
      values: {
        from_status: 'confirmed',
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
