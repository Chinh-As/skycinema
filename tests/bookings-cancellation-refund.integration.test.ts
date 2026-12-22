import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cancelBookingAtomic,
  handleRefundCallbackAtomic,
} from '../services/core/src/modules/bookings/booking-cancellation.repository';
import { handlePaymentCallbackAtomic } from '../services/core/src/modules/bookings/bookings-payments.repository';
import { createPgTestDb } from './helpers/core-db-test-helper';

const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();
const requirePg =
  process.env.REQUIRE_PG_TESTS === '1' ||
  process.env.REQUIRE_PG_TESTS === 'true' ||
  process.env.CI === 'true';

describe.skipIf(!pgUrl && !requirePg)(
  'Bookings Cancellation & Refund Lifecycle (Live PostgreSQL 17, T035)',
  () => {
    let db: Knex;
    const createdBookingIds: string[] = [];
    const createdHoldIds: string[] = [];

    beforeAll(async () => {
      if (!pgUrl) throw new Error('CORE_TEST_DATABASE_URL required');
      db = await createPgTestDb(pgUrl);
    });

    afterAll(async () => {
      if (createdBookingIds.length > 0) {
        await db('booking_refund_events')
          .whereIn('booking_id', createdBookingIds)
          .del();
        await db('booking_payment_events')
          .whereIn('booking_id', createdBookingIds)
          .del();
        await db('booking_status_history')
          .whereIn('booking_id', createdBookingIds)
          .del();
        await db('check_ins').whereIn('booking_id', createdBookingIds).del();
        await db('tickets').whereIn('booking_id', createdBookingIds).del();
        await db('booking_seats')
          .whereIn('booking_id', createdBookingIds)
          .del();
        await db('bookings').whereIn('id', createdBookingIds).del();
      }
      if (createdHoldIds.length > 0) {
        await db('seat_holds').whereIn('id', createdHoldIds).del();
      }
      await db.destroy();
    });

    async function seedConfirmedBooking() {
      const bookingId = randomUUID();
      const seatHoldId = randomUUID();
      const bookingCode = `SKC-CAN-${randomUUID().slice(0, 8).toUpperCase()}`;
      const showtimeId = `st-can-${randomUUID()}`;
      const seatId = randomUUID();
      const ticketId = randomUUID();
      const txRef = randomUUID();
      const now = new Date();
      createdBookingIds.push(bookingId);
      createdHoldIds.push(seatHoldId);

      await db('seat_holds').insert({
        id: seatHoldId,
        showtime_id: showtimeId,
        holder_type: 'guest',
        guest_session_hash: `hash-${seatHoldId}`,
        status: 'converted',
        created_at: now,
        expires_at: new Date(now.getTime() + 5 * 60_000),
      });

      await db('bookings').insert({
        id: bookingId,
        seat_hold_id: seatHoldId,
        booking_code: bookingCode,
        showtime_id: showtimeId,
        customer_name: 'Trần Lan',
        customer_email: 'lan@skycinema.vn',
        customer_phone: '0909998888',
        status: 'confirmed',
        seats_subtotal_vnd: 150_000,
        combos_subtotal_vnd: 0,
        total_vnd: 150_000,
        payment_transaction_ref: txRef,
        hold_expires_at: now,
        confirmed_at: now,
        created_at: now,
        updated_at: now,
      });
      await db('booking_seats').insert({
        id: seatId,
        booking_id: bookingId,
        showtime_id: showtimeId,
        seat_id: 'seat-E5',
        seat_code: 'E5',
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 150_000,
        is_active: true,
      });
      await db('tickets').insert({
        id: ticketId,
        booking_id: bookingId,
        booking_seat_id: seatId,
        ticket_code: `SKC-${randomUUID().slice(0, 12).toUpperCase()}`,
        qr_payload: JSON.stringify({ v: 1, bookingCode }),
        status: 'valid',
        issued_at: now,
      });

      return { bookingId, bookingCode, showtimeId, seatId, ticketId, txRef };
    }

    it('rejects cancellation under 60 minutes before showtime', async () => {
      const { bookingId } = await seedConfirmedBooking();
      await expect(
        cancelBookingAtomic(db, {
          bookingId,
          showtimeStartsAt: new Date(Date.now() + 59 * 60_000),
          actor: { type: 'guest', id: 'guest-1' },
        }),
      ).rejects.toMatchObject({ status: 409, code: 'CANCELLATION_CUTOFF' });

      const booking = await db('bookings').where({ id: bookingId }).first();
      expect(booking.status).toBe('confirmed');
    });

    it('rejects cancellation when any ticket is already checked in', async () => {
      const { bookingId, ticketId, showtimeId } = await seedConfirmedBooking();
      await db('check_ins').insert({
        ticket_id: ticketId,
        booking_id: bookingId,
        cinema_id: 'cinema-test',
        showtime_id: showtimeId,
        checked_in_by: randomUUID(),
        checked_in_at: new Date(),
      });
      await expect(
        cancelBookingAtomic(db, {
          bookingId,
          showtimeStartsAt: new Date(Date.now() + 3 * 60 * 60_000),
          actor: { type: 'guest', id: 'guest-1' },
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'BOOKING_ALREADY_CHECKED_IN',
      });
    });

    it('cancels atomically, voids tickets, releases seats, stays idempotent, and handles refund callback ordering', async () => {
      const { bookingId, bookingCode, txRef } = await seedConfirmedBooking();
      const actor = { type: 'guest' as const, id: 'guest-ok' };
      const startsAt = new Date(Date.now() + 3 * 60 * 60_000);

      const cancelled = await cancelBookingAtomic(db, {
        bookingId,
        showtimeStartsAt: startsAt,
        actor,
      });
      expect(cancelled.bookingStatus).toBe('cancelled');
      expect(cancelled.refundStatus).toBe('pending');
      expect(cancelled.refundAmountVnd).toBe(150_000);

      const seats = await db('booking_seats').where({ booking_id: bookingId });
      expect(seats[0].is_active).toBe(false);
      const tickets = await db('tickets').where({ booking_id: bookingId });
      expect(tickets[0].status).toBe('voided');
      const history = await db('booking_status_history').where({
        booking_id: bookingId,
      });
      expect(history).toHaveLength(1);
      expect(history[0].to_status).toBe('cancelled');

      // Duplicate cancellation is idempotent
      const replayCancel = await cancelBookingAtomic(db, {
        bookingId,
        showtimeStartsAt: startsAt,
        actor,
      });
      expect(replayCancel.bookingStatus).toBe('cancelled');

      // Refund callback succeeded -> refunded
      const refundId = randomUUID();
      const evtSucceeded = randomUUID();
      const okAck = await handleRefundCallbackAtomic(db, {
        paymentEventId: evtSucceeded,
        refundId,
        paymentTransactionId: txRef,
        bookingRef: bookingCode,
        amountVnd: 150_000,
        status: 'succeeded',
        reason: 'booking_cancelled',
        confirmedAtIso: new Date().toISOString(),
      });
      expect(okAck.refundStatus).toBe('refunded');
      expect(okAck.alreadyProcessed).toBe(false);

      // Duplicate callback ignored
      const dupAck = await handleRefundCallbackAtomic(db, {
        paymentEventId: evtSucceeded,
        refundId,
        paymentTransactionId: txRef,
        bookingRef: bookingCode,
        amountVnd: 150_000,
        status: 'succeeded',
        reason: 'booking_cancelled',
        confirmedAtIso: new Date().toISOString(),
      });
      expect(dupAck.alreadyProcessed).toBe(true);
      expect(dupAck.refundStatus).toBe('refunded');

      // Out-of-order failed callback MUST NOT downgrade refunded
      const lateFailAck = await handleRefundCallbackAtomic(db, {
        paymentEventId: randomUUID(),
        refundId,
        paymentTransactionId: txRef,
        bookingRef: bookingCode,
        amountVnd: 150_000,
        status: 'failed',
        reason: 'booking_cancelled',
        confirmedAtIso: new Date().toISOString(),
      });
      expect(lateFailAck.refundStatus).toBe('refunded');

      // Late payment callback must not reactivate cancelled booking
      const latePay = await handlePaymentCallbackAtomic(db, {
        paymentEventId: randomUUID(),
        paymentTransactionId: randomUUID(),
        bookingRef: bookingCode,
        status: 'succeeded',
        amountVnd: 150_000,
        confirmedAtIso: new Date().toISOString(),
      });
      expect(latePay.bookingStatus).toBe('cancelled');
    });
  },
);
