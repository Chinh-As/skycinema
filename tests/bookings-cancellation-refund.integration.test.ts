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
        await db('core_notification_outbox')
          .whereIn('reference_id', createdBookingIds)
          .del();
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
      const outbox = await db('core_notification_outbox').where({
        reference_id: bookingId,
        template_key: 'booking_cancelled',
      });
      expect(outbox).toHaveLength(1);
      expect(outbox[0].idempotency_key).toBe(`booking_cancelled:${bookingId}`);
      expect(outbox[0].recipient_email).toBe('lan@skycinema.vn');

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

    it('accepts booking_expired and amount_mismatch refund callbacks matched via booking_payment_events', async () => {
      const now = new Date();
      // 1) Expired booking with late payment recorded in booking_payment_events
      const expiredBookingId = randomUUID();
      const expiredHoldId = randomUUID();
      const expiredShowtimeId = `st-exp-${randomUUID()}`;
      const expiredCode = `SKC-EXP-${randomUUID().slice(0, 8).toUpperCase()}`;
      const expiredTxId = randomUUID();
      createdBookingIds.push(expiredBookingId);
      createdHoldIds.push(expiredHoldId);
      await db('seat_holds').insert({
        id: expiredHoldId,
        showtime_id: expiredShowtimeId,
        holder_type: 'guest',
        guest_session_hash: `hash-${expiredHoldId}`,
        status: 'converted',
        created_at: now,
        expires_at: new Date(now.getTime() + 5 * 60_000),
      });
      await db('bookings').insert({
        id: expiredBookingId,
        seat_hold_id: expiredHoldId,
        booking_code: expiredCode,
        showtime_id: expiredShowtimeId,
        customer_name: 'Lê Minh',
        customer_email: 'minh@skycinema.vn',
        customer_phone: '0901112222',
        status: 'expired',
        seats_subtotal_vnd: 120_000,
        combos_subtotal_vnd: 0,
        total_vnd: 120_000,
        refund_status: 'required',
        hold_expires_at: now,
        expired_at: now,
        created_at: now,
        updated_at: now,
      });
      await db('booking_payment_events').insert({
        booking_id: expiredBookingId,
        booking_code: expiredCode,
        payment_event_id: randomUUID(),
        payment_transaction_id: expiredTxId,
        callback_status: 'succeeded',
        amount_vnd: 120_000,
        handling_outcome: 'late_payment_refund_required',
        confirmed_at: now,
        received_at: now,
      });

      await expect(
        handleRefundCallbackAtomic(db, {
          paymentEventId: randomUUID(),
          refundId: randomUUID(),
          paymentTransactionId: expiredTxId,
          bookingRef: expiredCode,
          eventType: 'payment.refunded',
          status: 'succeeded',
          amountVnd: 1,
          reason: 'booking_expired',
          confirmedAtIso: now.toISOString(),
        }),
      ).rejects.toMatchObject({ code: 'REFUND_CONFLICT' });
      await expect(
        handleRefundCallbackAtomic(db, {
          paymentEventId: randomUUID(),
          refundId: randomUUID(),
          paymentTransactionId: randomUUID(),
          bookingRef: expiredCode,
          eventType: 'payment.refunded',
          status: 'succeeded',
          amountVnd: 120_000,
          reason: 'booking_expired',
          confirmedAtIso: now.toISOString(),
        }),
      ).rejects.toMatchObject({ code: 'REFUND_CONFLICT' });

      const expiredAck = await handleRefundCallbackAtomic(db, {
        paymentEventId: randomUUID(),
        refundId: randomUUID(),
        paymentTransactionId: expiredTxId,
        bookingRef: expiredCode,
        eventType: 'payment.refunded',
        status: 'succeeded',
        amountVnd: 120_000,
        reason: 'booking_expired',
        confirmedAtIso: now.toISOString(),
      });
      expect(expiredAck.accepted).toBe(true);
      expect(expiredAck.refundStatus).toBe('refunded');

      // 2) Amount mismatch booking with refund_status='required' and mismatched event amount
      const mismatchBookingId = randomUUID();
      const mismatchHoldId = randomUUID();
      const mismatchShowtimeId = `st-mm-${randomUUID()}`;
      const mismatchCode = `SKC-MM-${randomUUID().slice(0, 8).toUpperCase()}`;
      const mismatchTxId = randomUUID();
      createdBookingIds.push(mismatchBookingId);
      createdHoldIds.push(mismatchHoldId);
      await db('seat_holds').insert({
        id: mismatchHoldId,
        showtime_id: mismatchShowtimeId,
        holder_type: 'guest',
        guest_session_hash: `hash-${mismatchHoldId}`,
        status: 'converted',
        created_at: now,
        expires_at: new Date(now.getTime() + 5 * 60_000),
      });
      await db('bookings').insert({
        id: mismatchBookingId,
        seat_hold_id: mismatchHoldId,
        booking_code: mismatchCode,
        showtime_id: mismatchShowtimeId,
        customer_name: 'Phạm Hoa',
        customer_email: 'hoa@skycinema.vn',
        customer_phone: '0903334444',
        status: 'pending_payment',
        seats_subtotal_vnd: 150_000,
        combos_subtotal_vnd: 0,
        total_vnd: 150_000,
        refund_status: 'required',
        hold_expires_at: new Date(now.getTime() + 5 * 60_000),
        created_at: now,
        updated_at: now,
      });
      await db('booking_payment_events').insert({
        booking_id: mismatchBookingId,
        booking_code: mismatchCode,
        payment_event_id: randomUUID(),
        payment_transaction_id: mismatchTxId,
        callback_status: 'succeeded',
        amount_vnd: 99_000,
        handling_outcome: 'amount_mismatch',
        confirmed_at: now,
        received_at: now,
      });

      await expect(
        handleRefundCallbackAtomic(db, {
          paymentEventId: randomUUID(),
          refundId: randomUUID(),
          paymentTransactionId: mismatchTxId,
          bookingRef: mismatchCode,
          eventType: 'payment.refunded',
          status: 'succeeded',
          amountVnd: 1,
          reason: 'amount_mismatch',
          confirmedAtIso: now.toISOString(),
        }),
      ).rejects.toMatchObject({ code: 'REFUND_CONFLICT' });
      await expect(
        handleRefundCallbackAtomic(db, {
          paymentEventId: randomUUID(),
          refundId: randomUUID(),
          paymentTransactionId: randomUUID(),
          bookingRef: mismatchCode,
          eventType: 'payment.refunded',
          status: 'succeeded',
          amountVnd: 99_000,
          reason: 'amount_mismatch',
          confirmedAtIso: now.toISOString(),
        }),
      ).rejects.toMatchObject({ code: 'REFUND_CONFLICT' });

      const mismatchAck = await handleRefundCallbackAtomic(db, {
        paymentEventId: randomUUID(),
        refundId: randomUUID(),
        paymentTransactionId: mismatchTxId,
        bookingRef: mismatchCode,
        eventType: 'payment.refunded',
        status: 'succeeded',
        amountVnd: 99_000,
        reason: 'amount_mismatch',
        confirmedAtIso: now.toISOString(),
      });
      expect(mismatchAck.accepted).toBe(true);
      expect(mismatchAck.refundStatus).toBe('refunded');
    });

    it('supports cancelling pending_payment and 2 consecutive book -> pay -> cancel cycles on the same seat', async () => {
      const now = new Date();
      const startsAt = new Date(now.getTime() + 3 * 60 * 60_000);
      const showtimeId = `st-cycle-${randomUUID()}`;
      const actor = { type: 'user' as const, id: 'user-cycle' };

      // Round 0: pending_payment -> cancel immediately (refundStatus: 'none')
      const pendingHoldId = randomUUID();
      const pendingBookingId = randomUUID();
      createdHoldIds.push(pendingHoldId);
      createdBookingIds.push(pendingBookingId);
      await db('seat_holds').insert({
        id: pendingHoldId,
        showtime_id: showtimeId,
        holder_type: 'user',
        user_id: actor.id,
        status: 'converted',
        created_at: now,
        expires_at: new Date(now.getTime() + 5 * 60_000),
      });
      await db('bookings').insert({
        id: pendingBookingId,
        seat_hold_id: pendingHoldId,
        booking_code: `SKC-P-${randomUUID().slice(0, 8).toUpperCase()}`,
        showtime_id: showtimeId,
        customer_name: 'Cycle User',
        customer_email: 'cycle@skycinema.vn',
        customer_phone: '0901234567',
        status: 'pending_payment',
        seats_subtotal_vnd: 75_000,
        combos_subtotal_vnd: 0,
        total_vnd: 75_000,
        refund_status: 'none',
        hold_expires_at: new Date(now.getTime() + 5 * 60_000),
        created_at: now,
        updated_at: now,
      });
      await db('booking_seats').insert({
        id: randomUUID(),
        booking_id: pendingBookingId,
        showtime_id: showtimeId,
        seat_id: 'seat-A1',
        seat_code: 'A1',
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 75_000,
        is_active: true,
      });

      const pendingCancel = await cancelBookingAtomic(db, {
        bookingId: pendingBookingId,
        showtimeStartsAt: startsAt,
        actor,
      });
      expect(pendingCancel.refundStatus).toBe('none');
      expect(pendingCancel.refundAmountVnd).toBe(0);
      expect(pendingCancel.releasedSeats?.seatIds).toEqual(['seat-A1']);

      // Round 1 & 2: Book seat-A1 -> Pay -> Cancel -> Rebook seat-A1 -> Pay -> Cancel
      const ticketCodes: string[] = [];
      for (const round of [1, 2]) {
        const holdId = randomUUID();
        const bookingId = randomUUID();
        const bookingCode = `SKC-C${round}-${randomUUID().slice(0, 8).toUpperCase()}`;
        const txId = randomUUID();
        createdHoldIds.push(holdId);
        createdBookingIds.push(bookingId);

        await db('seat_holds').insert({
          id: holdId,
          showtime_id: showtimeId,
          holder_type: 'user',
          user_id: actor.id,
          status: 'converted',
          created_at: now,
          expires_at: new Date(now.getTime() + 5 * 60_000),
        });
        await db('bookings').insert({
          id: bookingId,
          seat_hold_id: holdId,
          booking_code: bookingCode,
          showtime_id: showtimeId,
          customer_name: 'Cycle User',
          customer_email: 'cycle@skycinema.vn',
          customer_phone: '0901234567',
          status: 'pending_payment',
          seats_subtotal_vnd: 75_000,
          combos_subtotal_vnd: 0,
          total_vnd: 75_000,
          refund_status: 'none',
          hold_expires_at: new Date(now.getTime() + 5 * 60_000),
          created_at: now,
          updated_at: now,
        });
        await db('booking_seats').insert({
          id: randomUUID(),
          booking_id: bookingId,
          showtime_id: showtimeId,
          seat_id: 'seat-A1',
          seat_code: 'A1',
          seat_type: 'standard',
          seat_count: 1,
          unit_price_vnd: 75_000,
          is_active: true,
        });

        const paid = await handlePaymentCallbackAtomic(db, {
          paymentEventId: randomUUID(),
          paymentTransactionId: txId,
          bookingRef: bookingCode,
          status: 'succeeded',
          amountVnd: 75_000,
          confirmedAtIso: now.toISOString(),
        });
        expect(paid.bookingStatus).toBe('confirmed');

        const [ticket] = await db('tickets').where({ booking_id: bookingId });
        expect(ticket.status).toBe('valid');
        ticketCodes.push(String(ticket.ticket_code));

        const cancelled = await cancelBookingAtomic(db, {
          bookingId,
          showtimeStartsAt: startsAt,
          actor,
        });
        expect(cancelled.bookingStatus).toBe('cancelled');
        expect(cancelled.refundStatus).toBe('pending');
        expect(cancelled.releasedSeats?.seatIds).toEqual(['seat-A1']);

        const [voidedTicket] = await db('tickets').where({ id: ticket.id });
        expect(voidedTicket.status).toBe('voided');
      }

      expect(ticketCodes[0]).not.toBe(ticketCodes[1]);
      const activeRows = await db('booking_seats').where({
        showtime_id: showtimeId,
        seat_id: 'seat-A1',
        is_active: true,
      });
      expect(activeRows).toHaveLength(0);
    });
  },
);
