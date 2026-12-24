import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handlePaymentCallbackAtomic } from '../services/core/src/modules/bookings/bookings-payments.repository';
import { createPgTestDb } from './helpers/core-db-test-helper';

const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();
const requirePg =
  process.env.REQUIRE_PG_TESTS === '1' ||
  process.env.REQUIRE_PG_TESTS === 'true' ||
  process.env.CI === 'true';

describe.skipIf(!pgUrl && !requirePg)(
  'Bookings Per-Admission Tickets Lifecycle (Live PostgreSQL 17, T025)',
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

    async function seedPendingBookingWithCoupleAndSingle() {
      const bookingId = randomUUID();
      const seatHoldId = randomUUID();
      const bookingCode = `SKC-TKT-${randomUUID().slice(0, 8).toUpperCase()}`;
      const showtimeId = `st-tkt-${randomUUID()}`;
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
        customer_name: 'Nguyễn Minh',
        customer_email: 'minh@skycinema.vn',
        customer_phone: '0901234567',
        status: 'pending_payment',
        seats_subtotal_vnd: 225_000,
        combos_subtotal_vnd: 0,
        total_vnd: 225_000,
        hold_expires_at: new Date(now.getTime() + 5 * 60_000),
        created_at: now,
        updated_at: now,
      });

      await db('booking_seats').insert([
        {
          id: randomUUID(),
          booking_id: bookingId,
          showtime_id: showtimeId,
          seat_id: 'seat-A1',
          seat_code: 'A1',
          seat_type: 'standard',
          seat_count: 1,
          unit_price_vnd: 75_000,
          is_active: true,
        },
        {
          id: randomUUID(),
          booking_id: bookingId,
          showtime_id: showtimeId,
          seat_id: 'seat-H1-H2',
          seat_code: 'H1-H2',
          seat_type: 'couple',
          seat_count: 2,
          unit_price_vnd: 150_000,
          is_active: true,
        },
      ]);

      return { bookingId, bookingCode, showtimeId };
    }

    it('issues one unique ticket and QR per admission (2 for couple seat) and stays idempotent on callback replay', async () => {
      const { bookingId, bookingCode } =
        await seedPendingBookingWithCoupleAndSingle();
      const paymentEventId = `evt-${randomUUID()}`;
      const paymentTransactionId = randomUUID();
      const confirmedAtIso = new Date().toISOString();

      const first = await handlePaymentCallbackAtomic(db, {
        paymentEventId,
        paymentTransactionId,
        bookingRef: bookingCode,
        status: 'succeeded',
        amountVnd: 225_000,
        confirmedAtIso,
      });
      expect(first.outcome).toBe('confirmed');
      expect(first.alreadyProcessed).toBe(false);

      const tickets = await db('tickets')
        .where({ booking_id: bookingId })
        .orderBy('ticket_code', 'asc');
      // 1 single + 2 couple = 3 admissions
      expect(tickets).toHaveLength(3);
      const codes = new Set(tickets.map((t) => t.ticket_code));
      const qrPayloads = new Set(tickets.map((t) => t.qr_payload));
      expect(codes.size).toBe(3);
      expect(qrPayloads.size).toBe(3);
      for (const t of tickets) {
        expect(t.status).toBe('valid');
        expect(t.booking_seat_id).toBeTruthy();
        const parsed = JSON.parse(String(t.qr_payload));
        expect(parsed.ticketCode).toBe(t.ticket_code);
        expect(parsed.bookingCode).toBe(bookingCode);
      }

      // Replay exact same callback -> no duplicates, unchanged QR payloads
      const replay = await handlePaymentCallbackAtomic(db, {
        paymentEventId,
        paymentTransactionId,
        bookingRef: bookingCode,
        status: 'succeeded',
        amountVnd: 225_000,
        confirmedAtIso,
      });
      expect(replay.alreadyProcessed).toBe(true);

      const afterReplay = await db('tickets')
        .where({ booking_id: bookingId })
        .orderBy('ticket_code', 'asc');
      expect(afterReplay).toHaveLength(3);
      expect(afterReplay.map((t) => t.qr_payload)).toEqual(
        tickets.map((t) => t.qr_payload),
      );

      // Outbox job contains all 3 tickets atomically
      const outbox = await db('core_notification_outbox')
        .where({ reference_id: bookingId, template_key: 'booking_ticket' })
        .first();
      expect(outbox).toBeDefined();
      const payload =
        typeof outbox.payload === 'string'
          ? JSON.parse(outbox.payload)
          : outbox.payload;
      expect(payload.tickets).toHaveLength(3);
      expect(payload.qrContent).toBeTruthy();

      // Independent status update on one ticket does not affect others
      await db('tickets')
        .where({ id: tickets[0].id })
        .update({ status: 'used' });
      const statuses = await db('tickets')
        .where({ booking_id: bookingId })
        .select('status');
      expect(statuses.filter((s) => s.status === 'used')).toHaveLength(1);
      expect(statuses.filter((s) => s.status === 'valid')).toHaveLength(2);
    });
  },
);
