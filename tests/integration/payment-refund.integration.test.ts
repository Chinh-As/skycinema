import { randomUUID } from 'node:crypto';
import express from 'express';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCallbackWorker } from '../../services/payment/src/modules/callbacks/worker';
import { SimulatorGatewayAdapter } from '../../services/payment/src/modules/transactions/gateway-adapter';
import { createPaymentRouter } from '../../services/payment/src/modules/transactions/routes';
import { createPaymentService } from '../../services/payment/src/modules/transactions/service';

const pgUrl = process.env.PAYMENT_TEST_DATABASE_URL?.trim();
const requirePg = process.env.REQUIRE_PG_TESTS === '1';
const TEST_SECRET = 'test-payment-service-secret-32-chars!!';

describe.skipIf(!pgUrl && !requirePg)(
  'POST /api/v1/payments/transactions/:id/refund (PostgreSQL, T033)',
  () => {
    const db = knex({ client: 'pg', connection: pgUrl });
    const service = createPaymentService({
      database: db,
      frontendUrl: 'http://localhost:8080',
      gateway: new SimulatorGatewayAdapter(),
    });
    const app = express();
    app.use(express.json());
    app.use(
      '/api/v1/payments/transactions',
      createPaymentRouter({ secret: TEST_SECRET, service }),
    );

    beforeAll(async () => {
      if (!pgUrl) throw new Error('PAYMENT_TEST_DATABASE_URL required');
      await db.migrate.latest({ directory: 'services/payment/migrations' });
    });

    beforeEach(async () => {
      await db.raw(
        'TRUNCATE payment_webhook_attempts, payment_webhook_events, payment_refunds, payment_transactions',
      );
    });

    afterAll(async () => {
      await db('payment_webhook_attempts').del();
      await db('payment_webhook_events').del();
      await db('payment_refunds').del();
      await db('payment_transactions').del();
      await db.destroy();
    });

    it('executes idempotent refund, rejects conflicting key, and queues payment.refunded webhook', async () => {
      const paymentId = randomUUID();
      const now = new Date();
      await db('payment_transactions').insert({
        id: paymentId,
        booking_ref: `SKC-REF-${paymentId.slice(0, 8)}`,
        caller_service: 'core',
        idempotency_key: `tx-${paymentId}`,
        request_hash: 'a'.repeat(64),
        amount_vnd: 150_000,
        currency: 'VND',
        description: 'Test refund',
        status: 'succeeded',
        expires_at: new Date(now.getTime() + 300_000),
        completed_at: now,
        created_at: now,
        updated_at: now,
      });

      const key = `refund:booking-1:${paymentId}`;
      const first = await request(app)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_expired' });
      expect(first.status).toBe(201);
      expect(first.body.data.amountVnd).toBe(150_000);
      expect(first.body.data.status).toBe('succeeded');

      const replay = await request(app)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_expired' });
      expect(replay.status).toBe(200);
      expect(replay.body.data.refundId).toBe(first.body.data.refundId);

      // Full refunds are semantically identical whether the full amount is omitted
      // (admin/manual path) or explicit (durable Core worker).
      const explicitFull = await request(app)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_expired', amountVnd: 150_000 });
      expect(explicitFull.status).toBe(200);
      expect(explicitFull.body.data.refundId).toBe(first.body.data.refundId);
      await request(app)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_expired', amountVnd: 100_000 })
        .expect(409);

      const conflict = await request(app)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_cancelled' });
      expect(conflict.status).toBe(409);

      const webhook = await db('payment_webhook_events')
        .where({ payment_id: paymentId, event_type: 'payment.refunded' })
        .first();
      expect(webhook).toBeDefined();
      expect(webhook.refund_id).toBe(first.body.data.refundId);
    });

    it('T036: inserts pending refund before gateway call, reuses stable refundId on retry after failure, and enforces one refund per payment under concurrency', async () => {
      const paymentId = randomUUID();
      const now = new Date();
      await db('payment_transactions').insert({
        id: paymentId,
        booking_ref: `SKC-RF2-${paymentId.slice(0, 8)}`,
        caller_service: 'core',
        idempotency_key: `tx-${paymentId}`,
        request_hash: 'b'.repeat(64),
        amount_vnd: 200_000,
        currency: 'VND',
        description: 'Test durable refund retry',
        status: 'succeeded',
        expires_at: new Date(now.getTime() + 300_000),
        completed_at: now,
        created_at: now,
        updated_at: now,
      });

      const seenRefundIds: string[] = [];
      let shouldFail = true;
      let sawPendingRowBeforeReturn = false;

      const flakyGateway = new SimulatorGatewayAdapter();
      flakyGateway.refundCharge = async (input) => {
        seenRefundIds.push(input.refundId);
        const row = await db('payment_refunds')
          .where({ id: input.refundId })
          .first();
        if (row?.status === 'pending') {
          sawPendingRowBeforeReturn = true;
        }
        if (shouldFail) {
          return { status: 'failed', failureCode: 'SIM_GATEWAY_TIMEOUT' };
        }
        return { status: 'succeeded' };
      };

      const retryService = createPaymentService({
        database: db,
        frontendUrl: 'http://localhost:8080',
        gateway: flakyGateway,
      });
      const retryApp = express();
      retryApp.use(express.json());
      retryApp.use(
        '/api/v1/payments/transactions',
        createPaymentRouter({ secret: TEST_SECRET, service: retryService }),
      );

      const key = `refund:booking-2:${paymentId}`;

      // 1. First attempt fails at gateway -> pending row existed before gateway call, persisted as failed
      const failed = await request(retryApp)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_cancelled' });
      expect(sawPendingRowBeforeReturn).toBe(true);
      expect(failed.status).toBe(201);
      expect(failed.body.data.status).toBe('failed');
      const stableRefundId = failed.body.data.refundId;

      // 2. Concurrent retry after failure -> same refundId reused, only 1 row in payment_refunds
      shouldFail = false;
      const [r1, r2] = await Promise.all([
        request(retryApp)
          .post(`/api/v1/payments/transactions/${paymentId}/refund`)
          .set('X-Service-Secret', TEST_SECRET)
          .set('Idempotency-Key', key)
          .send({ reason: 'booking_cancelled' }),
        request(retryApp)
          .post(`/api/v1/payments/transactions/${paymentId}/refund`)
          .set('X-Service-Secret', TEST_SECRET)
          .set('Idempotency-Key', key)
          .send({ reason: 'booking_cancelled' }),
      ]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r1.body.data.refundId).toBe(stableRefundId);
      expect(r2.body.data.refundId).toBe(stableRefundId);
      expect(seenRefundIds.every((id) => id === stableRefundId)).toBe(true);

      const refundRows = await db('payment_refunds').where({
        payment_id: paymentId,
      });
      expect(refundRows).toHaveLength(1);
      expect(refundRows[0].status).toBe('succeeded');

      // 3. Different idempotency key for same payment must NOT create a second refund
      const secondKey = await request(retryApp)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', `refund:other:${paymentId}`)
        .send({ reason: 'booking_cancelled' });
      expect([200, 409]).toContain(secondKey.status);
      const finalRows = await db('payment_refunds').where({
        payment_id: paymentId,
      });
      expect(finalRows).toHaveLength(1);
    });

    it('T036b: inserts an immutable refund webhook event per attempt so failed-then-succeeded retries deliver cleanly', async () => {
      const paymentId = randomUUID();
      const now = new Date();
      await db('payment_transactions').insert({
        id: paymentId,
        booking_ref: `SKC-RF3-${paymentId.slice(0, 8)}`,
        caller_service: 'core',
        idempotency_key: `tx-${paymentId}`,
        request_hash: 'c'.repeat(64),
        amount_vnd: 250_000,
        currency: 'VND',
        description: 'Test refund webhook retry events',
        status: 'succeeded',
        expires_at: new Date(now.getTime() + 300_000),
        completed_at: now,
        created_at: now,
        updated_at: now,
      });

      let shouldFail = true;
      const flakyGateway = new SimulatorGatewayAdapter();
      flakyGateway.refundCharge = async () =>
        shouldFail
          ? { status: 'failed', failureCode: 'SIM_GATEWAY_TIMEOUT' }
          : { status: 'succeeded' };

      const retryService = createPaymentService({
        database: db,
        frontendUrl: 'http://localhost:8080',
        gateway: flakyGateway,
      });
      const retryApp = express();
      retryApp.use(express.json());
      retryApp.use(
        '/api/v1/payments/transactions',
        createPaymentRouter({ secret: TEST_SECRET, service: retryService }),
      );

      const worker = createCallbackWorker({
        database: db,
        url: 'http://localhost:8080/api/v1/internal/bookings/payment-callback',
        secret: TEST_SECRET,
        timeoutMs: 1000,
        fetchImpl: async (_url, init) => {
          const payload = JSON.parse(String(init?.body));
          return new Response(
            JSON.stringify({
              data: {
                accepted: true,
                alreadyProcessed: false,
                bookingRef: payload.bookingRef,
                refundId: payload.refundId,
                refundStatus:
                  payload.status === 'succeeded' ? 'refunded' : 'failed',
              },
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          );
        },
      });

      const key = `refund:booking-3:${paymentId}`;

      // 1. First attempt fails at gateway -> one pending refunded event queued.
      const failed = await request(retryApp)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_cancelled' });
      expect(failed.status).toBe(201);
      expect(failed.body.data.status).toBe('failed');
      const stableRefundId = failed.body.data.refundId;

      const firstPending = await db('payment_webhook_events')
        .where({ payment_id: paymentId, event_type: 'payment.refunded' })
        .first();
      expect(firstPending).toBeDefined();
      const firstEventId = firstPending.id as string;
      expect(firstPending.payload.paymentEventId).toBe(firstEventId);

      // 2. Deliver the failed-refund event cleanly.
      await expect(worker.processNext()).resolves.toBe(true);
      const firstDelivered = await db('payment_webhook_events')
        .where({ id: firstEventId })
        .first();
      expect(firstDelivered.delivery_status).toBe('delivered');
      expect(firstDelivered.attempt_count).toBe(1);
      expect(firstDelivered.id).toBe(firstDelivered.payload.paymentEventId);
      const firstAttempts = await db('payment_webhook_attempts').where({
        event_id: firstEventId,
      });
      expect(firstAttempts).toHaveLength(1);
      expect(firstAttempts[0].attempt_no).toBe(1);

      // 3. Retry with the same Idempotency-Key now succeeds.
      shouldFail = false;
      const retried = await request(retryApp)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_cancelled' });
      expect(retried.status).toBe(200);
      expect(retried.body.data.status).toBe('succeeded');
      expect(retried.body.data.refundId).toBe(stableRefundId);

      // 4. Two distinct immutable events exist for the two attempts.
      const events = await db('payment_webhook_events')
        .where({ payment_id: paymentId, event_type: 'payment.refunded' })
        .orderBy('created_at', 'asc');
      expect(events).toHaveLength(2);
      const failedEvent = events.find((row) => row.id === firstEventId);
      const succeededEvent = events.find((row) => row.id !== firstEventId);
      expect(failedEvent).toBeDefined();
      expect(succeededEvent).toBeDefined();
      expect(failedEvent.delivery_status).toBe('delivered');
      expect(failedEvent.payload.status).toBe('failed');
      expect(succeededEvent.delivery_status).toBe('pending');
      expect(succeededEvent.attempt_count).toBe(0);
      expect(succeededEvent.refund_id).toBe(stableRefundId);
      expect(succeededEvent.payload.status).toBe('succeeded');
      expect(succeededEvent.id).toBe(succeededEvent.payload.paymentEventId);

      // 5. Deliver the succeeded-refund event cleanly with its own attempt row.
      await expect(worker.processNext()).resolves.toBe(true);
      const succeededDelivered = await db('payment_webhook_events')
        .where({ id: succeededEvent.id })
        .first();
      expect(succeededDelivered.delivery_status).toBe('delivered');
      expect(succeededDelivered.last_error_code).toBeNull();
      expect(succeededDelivered.attempt_count).toBe(1);
      const succeededAttempts = await db('payment_webhook_attempts').where({
        event_id: succeededEvent.id,
      });
      expect(succeededAttempts).toHaveLength(1);
      expect(succeededAttempts[0].attempt_no).toBe(1);

      // 6. Non-refund payment events remain unique per (payment_id, event_type).
      const nonRefundPayload = {
        bookingRef: `SKC-RF3-${paymentId.slice(0, 8)}`,
      };
      const nonRefundRow = {
        id: randomUUID(),
        payment_id: paymentId,
        refund_id: null,
        event_type: 'payment.succeeded',
        payload: nonRefundPayload,
        raw_body: JSON.stringify(nonRefundPayload),
        delivery_status: 'pending',
        attempt_count: 0,
        max_attempts: 5,
        created_at: now,
        updated_at: now,
      };
      await db('payment_webhook_events').insert(nonRefundRow);
      await expect(
        db('payment_webhook_events').insert({
          ...nonRefundRow,
          id: randomUUID(),
        }),
      ).rejects.toBeTruthy();
    });

    it('persists payment_refunds status=pending when retrying a failed refund throws at the gateway', async () => {
      const paymentId = randomUUID();
      const now = new Date();
      await db('payment_transactions').insert({
        id: paymentId,
        booking_ref: `SKC-RF4-${paymentId.slice(0, 8)}`,
        caller_service: 'core',
        idempotency_key: `tx-${paymentId}`,
        request_hash: 'd'.repeat(64),
        amount_vnd: 180_000,
        currency: 'VND',
        description: 'Test refund gateway throw',
        status: 'succeeded',
        expires_at: new Date(now.getTime() + 300_000),
        completed_at: now,
        created_at: now,
        updated_at: now,
      });

      let mode: 'fail' | 'throw' = 'fail';
      const flakyGateway = new SimulatorGatewayAdapter();
      flakyGateway.refundCharge = async () => {
        if (mode === 'throw') {
          throw new Error('gateway socket hang up');
        }
        return { status: 'failed', failureCode: 'SIM_GATEWAY_TIMEOUT' };
      };

      const retryService = createPaymentService({
        database: db,
        frontendUrl: 'http://localhost:8080',
        gateway: flakyGateway,
      });
      const retryApp = express();
      retryApp.use(express.json());
      retryApp.use(
        '/api/v1/payments/transactions',
        createPaymentRouter({ secret: TEST_SECRET, service: retryService }),
      );

      const key = `refund:booking-4:${paymentId}`;
      const first = await request(retryApp)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_cancelled' });
      expect(first.status).toBe(201);
      expect(first.body.data.status).toBe('failed');

      mode = 'throw';
      const retried = await request(retryApp)
        .post(`/api/v1/payments/transactions/${paymentId}/refund`)
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ reason: 'booking_cancelled' });
      expect(retried.status).toBe(200);
      expect(retried.body.data.status).toBe('pending');

      const row = await db('payment_refunds')
        .where({ id: first.body.data.refundId })
        .first();
      expect(row?.status).toBe('pending');
      expect(row?.failure_code).toBeNull();
      expect(row?.completed_at).toBeNull();
    });
  },
);
