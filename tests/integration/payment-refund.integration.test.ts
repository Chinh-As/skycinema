import { randomUUID } from 'node:crypto';
import express from 'express';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  },
);
