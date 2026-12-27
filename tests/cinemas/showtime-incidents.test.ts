import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import {
  setupCinemasTestEnv,
  databaseUrl,
  demoCinemaId,
} from './cinemas-test-env';
import { signAccessToken } from '../../services/core/src/modules/auth';
import { cancelShowtimeForIncident } from '../../services/core/src/modules/bookings/showtime-cancellation.service';
import { dispatchNextRefundJob } from '../../services/core/src/modules/bookings/refund-worker';
import { handlePaymentCallbackAtomic } from '../../services/core/src/modules/bookings/bookings-payments.repository';
import { confirmTicketCheckInAtomic } from '../../services/core/src/modules/bookings/booking-checkin.repository';
import { lockBookableShowtime } from '../../services/core/src/modules/bookings/showtime-booking-lock';
import { cancelShowtimeRequestSchema } from '@skycinema/contracts';
import { PgBookingsRepository } from '../../services/core/src/modules/bookings/bookings.repository';
import type { PaymentServiceClient } from '../../services/core/src/modules/bookings/payment-client';

const admin = {
  userId: '00000000-0000-4000-8000-000000000001',
  role: 'admin' as const,
  cinemaIds: [],
};
const reason = 'Máy chiếu gặp sự cố, rạp không thể tiếp tục phục vụ.';

describe.skipIf(!databaseUrl)(
  'Incident cancellation and durable refunds (PostgreSQL)',
  () => {
    let env: Awaited<ReturnType<typeof setupCinemasTestEnv>>;
    beforeAll(async () => {
      env = await setupCinemasTestEnv();
    }, 30000);
    afterAll(async () => {
      await env?.teardown();
    });
    async function show(status = 'on_sale') {
      const room = await env.createRoom(
        demoCinemaId,
        'INC-' + randomUUID().slice(0, 8).toUpperCase(),
      );
      await request(env.app)
        .put(`/api/v1/cinemas/${demoCinemaId}/rooms/${room.id}/seats`)
        .set('Authorization', `Bearer ${env.testToken}`)
        .send({
          version: 0,
          seats: [
            { row: 'A', col: 1, type: 'standard' },
            { row: 'A', col: 2, type: 'standard' },
            { row: 'A', col: 3, type: 'standard' },
          ],
        })
        .expect(200);
      const [row] = await env
        .database('showtimes')
        .insert({
          movie_id: '00000000-0000-4000-8000-000000000301',
          room_id: room.id,
          format: '2D',
          status: 'on_sale',
          starts_at: new Date(
            Date.now() + (status === 'started' ? -5 : 30) * 60000,
          ),
          ends_at: new Date(Date.now() + 120 * 60000),
        })
        .returning('*');
      if (status !== 'on_sale')
        await env
          .database('showtimes')
          .where({ id: row.id })
          .update({ status });
      return row.id as string;
    }
    async function booking(
      showtimeId: string,
      status = 'confirmed',
      used = false,
      seat = 'A1',
    ) {
      const id = randomUUID(),
        holdId = randomUUID(),
        tx = randomUUID(),
        code = 'SKC-INC-' + randomUUID().slice(0, 8);
      await env.database('seat_holds').insert({
        id: holdId,
        showtime_id: showtimeId,
        holder_type: 'guest',
        guest_session_hash: holdId,
        status: 'converted',
        expires_at: new Date(Date.now() + 300000),
      });
      await env.database('bookings').insert({
        id,
        seat_hold_id: holdId,
        showtime_id: showtimeId,
        booking_code: code,
        guest_session_hash: holdId,
        customer_name: 'Khách kiểm thử',
        customer_email: 'guest@example.com',
        customer_phone: '0901234567',
        seats_subtotal_vnd: 100000,
        combos_subtotal_vnd: 50000,
        total_vnd: 150000,
        status,
        hold_expires_at: new Date(Date.now() + 300000),
        payment_transaction_ref: tx,
      });
      const [s] = await env
        .database('booking_seats')
        .insert({
          booking_id: id,
          showtime_id: showtimeId,
          seat_id: seat,
          seat_code: seat,
          seat_type: 'standard',
          seat_count: 1,
          unit_price_vnd: 100000,
        })
        .returning('id');
      const ticketCode = 'TKT-' + randomUUID().slice(0, 12);
      if (status === 'confirmed') {
        const [ticket] = await env
          .database('tickets')
          .insert({
            booking_id: id,
            booking_seat_id: s.id,
            ticket_code: ticketCode,
            qr_payload: ticketCode,
            status: used ? 'used' : 'valid',
          })
          .returning('id');
        if (used)
          await env.database('check_ins').insert({
            ticket_id: ticket.id,
            booking_id: id,
            cinema_id: demoCinemaId,
            showtime_id: showtimeId,
            checked_in_by: admin.userId,
          });
      }
      return { id, tx, code, ticketCode, holdId };
    }
    const cancel = (showtimeId: string) =>
      cancelShowtimeForIncident(env.database, {
        showtimeId,
        reason,
        auth: admin,
      });
    function client(
      refund = vi.fn(
        async (tx: string, input: { reason: string; amountVnd: number }) => ({
          data: {
            paymentId: tx,
            refundId: randomUUID(),
            amountVnd: input.amountVnd,
            reason: input.reason,
            status: 'succeeded',
            completedAtIso: new Date().toISOString(),
          },
        }),
      ),
    ) {
      return {
        api: { refundTransaction: refund } as unknown as PaymentServiceClient,
        refund,
      };
    }
    it('validates a meaningful reason and protects the endpoint with live role/scope checks', async () => {
      expect(
        cancelShowtimeRequestSchema.safeParse({ reason: '   ' }).success,
      ).toBe(false);
      const id = await show(),
        path = `/api/v1/admin/showtimes/${id}/cancel`;
      await request(env.app).post(path).send({ reason }).expect(401);
      await request(env.app)
        .post(path)
        .set('Authorization', `Bearer ${env.testToken}`)
        .send({ reason: 'x' })
        .expect(400);
      const customer = (
        await signAccessToken({
          userId: '00000000-0000-4000-8000-000000000004',
          role: 'customer',
          cinemaIds: [],
        })
      ).accessToken;
      await request(env.app)
        .get(path + '-preview')
        .set('Authorization', `Bearer ${customer}`)
        .expect(403);
      await request(env.app)
        .post(path)
        .set('Authorization', `Bearer ${customer}`)
        .send({ reason })
        .expect(403);
      await expect(
        cancelShowtimeForIncident(env.database, {
          showtimeId: id,
          reason,
          auth: { ...admin, role: 'manager', cinemaIds: [randomUUID()] },
        }),
      ).rejects.toMatchObject({ status: 403 });
      expect(
        (await env.database('showtimes').where({ id }).first()).status,
      ).toBe('on_sale');
    });
    it('cancels a started showtime, including checked-in tickets and the entire combo amount', async () => {
      const id = await show('started'),
        paid = await booking(id, 'confirmed', true);
      const preview = await request(env.app)
        .get(`/api/v1/admin/showtimes/${id}/cancel-preview`)
        .set('Authorization', `Bearer ${env.testToken}`)
        .expect(200);
      expect(preview.body.data).toEqual({
        bookingCount: 1,
        checkedInTickets: 1,
        refundAmountVnd: 150000,
      });
      const response = await request(env.app)
        .post(`/api/v1/admin/showtimes/${id}/cancel`)
        .set('Authorization', `Bearer ${env.testToken}`)
        .send({ reason })
        .expect(200);
      expect(response.body.data).toMatchObject({
        status: 'cancelled',
        cancelledBookings: 1,
        refundJobs: 1,
        alreadyCancelled: false,
      });
      expect(
        await env.database('bookings').where({ id: paid.id }).first(),
      ).toMatchObject({
        status: 'cancelled',
        refund_status: 'pending',
        cancellation_reason: 'showtime_cancelled',
      });
      expect(
        (await env.database('tickets').where({ booking_id: paid.id }).first())
          .status,
      ).toBe('voided');
      expect(
        await env.database('check_ins').where({ booking_id: paid.id }),
      ).toHaveLength(1);
      expect(
        (
          await env
            .database('core_refund_jobs')
            .where({ booking_id: paid.id })
            .first()
        ).amount_vnd,
      ).toBe(150000);
      expect(
        await env.database('showtimes').where({ id }).first(),
      ).toMatchObject({
        cancellation_reason: reason,
        cancelled_by: admin.userId,
        cancellation_actor_role: 'admin',
      });
    });
    it('releases unpaid bookings and active holds without scheduling a refund', async () => {
      const id = await show(),
        unpaid = await booking(id, 'pending_payment');
      const holdId = randomUUID();
      await env.database('seat_holds').insert({
        id: holdId,
        showtime_id: id,
        status: 'active',
        holder_type: 'guest',
        guest_session_hash: holdId,
        expires_at: new Date(Date.now() + 300000),
      });
      await env.database('seat_hold_items').insert({
        hold_id: holdId,
        showtime_id: id,
        seat_id: 'A3',
        seat_code: 'A3',
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 100000,
      });
      const result = await cancel(id);
      expect(result).toMatchObject({
        releasedHolds: 1,
        cancelledBookings: 1,
        refundJobs: 0,
      });
      expect(
        (await env.database('seat_holds').where({ id: holdId }).first()).status,
      ).toBe('released');
      expect(
        (
          await env
            .database('seat_hold_items')
            .where({ hold_id: holdId })
            .first()
        ).is_active,
      ).toBe(false);
      expect(
        (
          await env
            .database('booking_seats')
            .where({ booking_id: unpaid.id })
            .first()
        ).is_active,
      ).toBe(false);
      expect(
        (await env.database('bookings').where({ id: unpaid.id }).first())
          .refund_status,
      ).toBe('none');
    });
    it('is idempotent under concurrent requests and preserves the original reason and email', async () => {
      const id = await show(),
        paid = await booking(id);
      const results = await Promise.all([cancel(id), cancel(id)]);
      expect(results.filter((r) => r.alreadyCancelled)).toHaveLength(1);
      await cancelShowtimeForIncident(env.database, {
        showtimeId: id,
        reason: 'Một lý do khác không được ghi đè',
        auth: admin,
      });
      expect(
        (await env.database('showtimes').where({ id }).first())
          .cancellation_reason,
      ).toBe(reason);
      expect(
        await env.database('core_refund_jobs').where({ booking_id: paid.id }),
      ).toHaveLength(1);
      expect(
        await env
          .database('booking_status_history')
          .where({ booking_id: paid.id, to_status: 'cancelled' }),
      ).toHaveLength(1);
      expect(
        await env
          .database('core_notification_outbox')
          .where({ idempotency_key: `showtime_cancelled:${paid.id}` }),
      ).toHaveLength(1);
    });
    it('rejects completed showtimes and allows a manager assigned to this cinema', async () => {
      const completed = await show('completed');
      await expect(cancel(completed)).rejects.toMatchObject({
        code: 'CANCELLATION_NOT_ALLOWED',
      });
      const id = await show();
      expect(
        await cancelShowtimeForIncident(env.database, {
          showtimeId: id,
          reason,
          auth: { ...admin, role: 'manager', cinemaIds: [demoCinemaId] },
        }),
      ).toMatchObject({ status: 'cancelled' });
    });
    it('serializes check-in and sales against cancellation and never accepts a stale cached layout', async () => {
      const id = await show(),
        paid = await booking(id);
      await cancel(id);
      await expect(
        env.database.transaction((trx) => lockBookableShowtime(trx, id)),
      ).rejects.toMatchObject({ code: 'ONLINE_SALES_CLOSED' });
      await expect(
        confirmTicketCheckInAtomic(env.database, {
          showtimeId: id,
          ticketCode: paid.ticketCode,
          cinemaId: demoCinemaId,
          staffId: admin.userId,
        }),
      ).rejects.toMatchObject({ code: 'ONLINE_SALES_CLOSED' });
      let started!: () => void;
      const locked = new Promise<void>((resolve) => {
        started = resolve;
      });
      let release!: () => void;
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      const other = await show();
      const sale = env.database.transaction(async (trx) => {
        await lockBookableShowtime(trx, other);
        started();
        await hold;
      });
      await locked;
      let finished = false;
      const cancellation = cancel(other).then((r) => {
        finished = true;
        return r;
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(finished).toBe(false);
      release();
      await sale;
      await cancellation;
    });
    it('queues late payment after cancellation once and does not reactivate the ticket', async () => {
      const id = await show(),
        unpaid = await booking(id, 'pending_payment');
      await cancel(id);
      const payload = {
        paymentTransactionId: unpaid.tx,
        paymentEventId: randomUUID(),
        bookingRef: unpaid.code,
        status: 'succeeded' as const,
        amountVnd: 150000,
        confirmedAtIso: new Date().toISOString(),
      };
      const ack = await handlePaymentCallbackAtomic(env.database, payload);
      expect(ack).toMatchObject({
        bookingStatus: 'cancelled',
        refundRequired: true,
      });
      await handlePaymentCallbackAtomic(env.database, payload);
      expect(
        await env.database('core_refund_jobs').where({ booking_id: unpaid.id }),
      ).toHaveLength(1);
      expect(
        await env.database('tickets').where({ booking_id: unpaid.id }),
      ).toHaveLength(0);
    });
    it('keeps committed cancellation when Payment fails and retries with the same idempotency key', async () => {
      // Isolate dispatcher queue from jobs created by previous test cases.
      await env.database('core_refund_jobs').update({ status: 'done' });
      const id = await show(),
        paid = await booking(id);
      await cancel(id);
      const refundId = randomUUID(),
        refund = vi
          .fn()
          .mockRejectedValueOnce(new Error('timeout'))
          .mockImplementation(
            async (
              tx: string,
              input: { reason: string; amountVnd: number },
            ) => ({
              data: {
                paymentId: tx,
                refundId,
                amountVnd: input.amountVnd,
                reason: input.reason,
                status: 'succeeded',
              },
            }),
          );
      const gateway = client(refund),
        at = new Date();
      await dispatchNextRefundJob({
        database: env.database,
        client: gateway.api,
        now: () => at,
      });
      expect(
        (await env.database('bookings').where({ id: paid.id }).first()).status,
      ).toBe('cancelled');
      expect(
        (
          await env
            .database('core_refund_jobs')
            .where({ booking_id: paid.id })
            .first()
        ).status,
      ).toBe('pending');
      await dispatchNextRefundJob({
        database: env.database,
        client: gateway.api,
        now: () => new Date(at.getTime() + 10000),
      });
      expect(refund.mock.calls[0][2]).toBe(refund.mock.calls[1][2]);
      expect(refund.mock.calls[1][1]).toMatchObject({
        reason: 'showtime_cancelled',
        amountVnd: 150000,
      });
      expect(
        (await env.database('bookings').where({ id: paid.id }).first())
          .refund_status,
      ).toBe('refunded');
      expect(
        await env
          .database('core_notification_outbox')
          .where({ idempotency_key: `refund_completed:${paid.id}` }),
      ).toHaveLength(1);
      expect(
        await dispatchNextRefundJob({
          database: env.database,
          client: gateway.api,
        }),
      ).toBe(false);
    });
    it('keeps provider-pending refunds queued without exhausting the error budget or sending completion email', async () => {
      await env.database('core_refund_jobs').update({ status: 'done' });
      const id = await show(),
        paid = await booking(id);
      await cancel(id);
      const refundId = randomUUID();
      const refund = vi.fn(
        async (tx: string, input: { reason: string; amountVnd: number }) => ({
          data: {
            paymentId: tx,
            refundId,
            amountVnd: input.amountVnd,
            reason: input.reason,
            status: 'pending',
            completedAtIso: null,
          },
        }),
      );
      const gateway = client(refund as ReturnType<typeof client>['refund']);
      for (let i = 0; i < 10; i++) {
        await dispatchNextRefundJob({
          database: env.database,
          client: gateway.api,
          now: () => new Date(Date.now() + i * 31000),
        });
      }
      const job = await env
        .database('core_refund_jobs')
        .where({ booking_id: paid.id })
        .first();
      expect(job).toMatchObject({ status: 'pending', attempt_count: 0 });
      expect(
        (await env.database('bookings').where({ id: paid.id }).first())
          .refund_status,
      ).toBe('pending');
      expect(
        await env
          .database('core_notification_outbox')
          .where({ idempotency_key: `refund_completed:${paid.id}` }),
      ).toHaveLength(0);
      expect(refund).toHaveBeenCalledTimes(10);
    });
    it('claims a refund job only once across workers and recovers an abandoned lease', async () => {
      await env.database('core_refund_jobs').update({ status: 'done' });
      const id = await show(),
        paid = await booking(id);
      await cancel(id);
      await env
        .database('core_refund_jobs')
        .where({ booking_id: paid.id })
        .update({
          status: 'processing',
          lease_token: randomUUID(),
          locked_until: new Date(Date.now() - 1000),
        });
      const gateway = client();
      await Promise.all([
        dispatchNextRefundJob({ database: env.database, client: gateway.api }),
        dispatchNextRefundJob({ database: env.database, client: gateway.api }),
      ]);
      expect(gateway.refund).toHaveBeenCalledTimes(1);
      expect(
        (
          await env
            .database('core_refund_jobs')
            .where({ booking_id: paid.id })
            .first()
        ).status,
      ).toBe('done');
    });
    it('rolls back the entire incident if a required outbox write fails', async () => {
      const id = await show(),
        paid = await booking(id);
      await env
        .database('bookings')
        .where({ id: paid.id })
        .update({ customer_email: 'x'.repeat(260) });
      await expect(cancel(id)).rejects.toThrow();
      expect(
        (await env.database('showtimes').where({ id }).first()).status,
      ).toBe('on_sale');
      expect(
        (await env.database('bookings').where({ id: paid.id }).first()).status,
      ).toBe('confirmed');
      expect(
        (await env.database('tickets').where({ booking_id: paid.id }).first())
          .status,
      ).toBe('valid');
      expect(
        await env.database('core_refund_jobs').where({ booking_id: paid.id }),
      ).toHaveLength(0);
    });
    it('queues the received mismatched amount rather than refunding the booking total', async () => {
      const id = await show(),
        unpaid = await booking(id, 'pending_payment');
      await handlePaymentCallbackAtomic(env.database, {
        paymentTransactionId: unpaid.tx,
        paymentEventId: randomUUID(),
        bookingRef: unpaid.code,
        status: 'succeeded',
        amountVnd: 125000,
        confirmedAtIso: new Date().toISOString(),
      });
      expect(
        await env
          .database('core_refund_jobs')
          .where({ booking_id: unpaid.id })
          .first(),
      ).toMatchObject({ reason: 'amount_mismatch', amount_vnd: 125000 });
      expect(
        (
          await new PgBookingsRepository(env.database).findBookingByIdOrCode(
            unpaid.id,
          )
        )?.refundAmountVnd,
      ).toBe(125000);
      expect(
        await env.database('tickets').where({ booking_id: unpaid.id }),
      ).toHaveLength(0);
    });
    it('never marks a mismatched refund response as completed and exposes exhausted retries', async () => {
      await env.database('core_refund_jobs').update({ status: 'done' });
      const id = await show(),
        paid = await booking(id);
      await cancel(id);
      await env
        .database('core_refund_jobs')
        .where({ booking_id: paid.id })
        .update({ attempt_count: 7 });
      const refund = vi.fn(async () => ({
        data: {
          paymentId: paid.tx,
          refundId: randomUUID(),
          amountVnd: 1,
          reason: 'showtime_cancelled',
          status: 'succeeded',
        },
      }));
      await dispatchNextRefundJob({
        database: env.database,
        client: client(refund).api,
      });
      expect(
        (
          await env
            .database('core_refund_jobs')
            .where({ booking_id: paid.id })
            .first()
        ).status,
      ).toBe('failed');
      expect(
        await env.database('bookings').where({ id: paid.id }).first(),
      ).toMatchObject({ status: 'cancelled', refund_status: 'failed' });
      expect(
        await env
          .database('core_notification_outbox')
          .where({ idempotency_key: `refund_completed:${paid.id}` }),
      ).toHaveLength(0);
    });
  },
);
