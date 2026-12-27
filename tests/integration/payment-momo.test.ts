import { randomUUID } from 'node:crypto';
import express from 'express';
import knex from 'knex';
import request from 'supertest';
import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import {
  MomoClient,
  momoSignature,
} from '../../services/payment/src/modules/momo/client';
import { createMomoService } from '../../services/payment/src/modules/momo/service';
import { createPaymentService } from '../../services/payment/src/modules/transactions/service';
import { createPaymentCompletionService } from '../../services/payment/src/modules/callbacks/service';

const connection = process.env.PAYMENT_TEST_DATABASE_URL;
if (
  !connection ||
  !['127.0.0.1', 'localhost'].includes(new URL(connection).hostname) ||
  !new URL(connection).pathname.endsWith('_test')
)
  throw Error('Local _test database required');
const db = knex({ client: 'pg', connection });
const config = {
  partnerCode: 'test-partner',
  accessKey: 'test-access',
  secretKey: 'test-secret',
  ipnUrl: 'https://payment.example/api/v1/payments/momo/ipn',
  frontendUrl: 'https://web.example',
  timeoutMs: 30000,
};
let clock = new Date();
const send = vi.fn<typeof fetch>();
const client = new MomoClient(config, send);
const momo = createMomoService({
  database: db,
  client,
  maxAttempts: 5,
  now: () => clock,
});
const service = createPaymentService({
  database: db,
  frontendUrl: config.frontendUrl,
  provider: 'momo_sandbox',
  now: () => clock,
});
const app = express();
app.use(express.json());
app.use('/api/v1/payments', momo.router);
function respond(result: Record<string, unknown>) {
  send.mockImplementationOnce(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    return Response.json({
      partnerCode: config.partnerCode,
      orderId: body.orderId,
      requestId: body.requestId,
      ...result,
    });
  });
}
async function payment() {
  return (
    await service.create({
      bookingRef: 'SKC-TEST-0001',
      idempotencyKey: randomUUID(),
      description: 'SkyCinema',
      amountVnd: 75000,
      currency: 'VND',
      expiresAtIso: new Date(clock.getTime() + 240000).toISOString(),
    })
  ).response.data;
}
function ipn(id: string, overrides: Record<string, unknown> = {}) {
  const fields = {
    partnerCode: config.partnerCode,
    orderId: id,
    requestId: id,
    amount: 75000,
    transId: '123456',
    resultCode: 0,
    responseTime: clock.getTime(),
    orderInfo: 'SkyCinema',
    orderType: 'momo_wallet',
    payType: 'web',
    extraData: '',
    message: 'Successful',
    ...overrides,
  };
  return {
    ...fields,
    signature: momoSignature(config.secretKey, {
      accessKey: config.accessKey,
      ...fields,
    } as Record<string, string | number>),
  };
}
beforeAll(async () => {
  await db.migrate.latest({ directory: 'services/payment/migrations' });
});
beforeEach(async () => {
  await db.raw(
    'TRUNCATE payment_webhook_attempts, payment_webhook_events, payment_refunds, payment_transactions',
  );
  clock = new Date();
  send.mockReset();
});
afterAll(async () => {
  await db.destroy();
});
describe('Durable MoMo Sandbox integration', () => {
  it('recovers a crashed lease by querying and leaves authorization pending', async () => {
    const p = await payment();
    await db('payment_transactions')
      .where({ id: p.paymentTransactionId })
      .update({
        gateway_phase: 'query',
        gateway_lease_token: randomUUID(),
        gateway_lease_until: new Date(clock.getTime() - 1),
      });
    respond({ resultCode: 9000, amount: 75000, transId: '123456' });
    await momo.tick();
    expect(String(send.mock.calls[0][0])).toMatch(/\/query$/);
    expect((await service.get(p.paymentTransactionId))?.data.status).toBe(
      'pending',
    );
    expect(await db('payment_webhook_events')).toHaveLength(0);
  });
  it('never starts a charge for a hold that expired before the worker ran', async () => {
    const p = await payment();
    clock = new Date(clock.getTime() + 300000);
    respond({ resultCode: 42 });
    await momo.tick();
    expect(String(send.mock.calls[0][0])).toMatch(/\/query$/);
    expect(
      (
        await db('payment_transactions')
          .where({ id: p.paymentTransactionId })
          .first()
      ).gateway_phase,
    ).toBe('query');
  });
  it('initializes asynchronously without marking paid; signed duplicate IPNs emit one success event', async () => {
    const p = await payment();
    expect(p.gatewayCheckoutUrl).toBeNull();
    respond({
      resultCode: 0,
      amount: 75000,
      payUrl: 'https://test-payment.momo.vn/v2/gateway/pay',
    });
    await momo.tick();
    expect((await service.get(p.paymentTransactionId))?.data.status).toBe(
      'pending',
    );
    expect(
      (await service.get(p.paymentTransactionId))?.data.gatewayCheckoutUrl,
    ).toContain('test-payment.momo.vn');
    await request(app)
      .post('/api/v1/payments/momo/ipn')
      .send(ipn(p.paymentTransactionId))
      .expect(204);
    await request(app)
      .post('/api/v1/payments/momo/ipn')
      .send(ipn(p.paymentTransactionId))
      .expect(204);
    expect(
      (
        await db('payment_webhook_events').where({
          event_type: 'payment.succeeded',
        })
      ).length,
    ).toBe(1);
    expect((await service.get(p.paymentTransactionId))?.data.status).toBe(
      'succeeded',
    );
  });
  it('rejects forged signatures and blocks simulation of genuine MoMo transactions', async () => {
    const p = await payment();
    await request(app)
      .post('/api/v1/payments/momo/ipn')
      .send({ ...ipn(p.paymentTransactionId), signature: '0'.repeat(64) })
      .expect(401);
    await expect(
      createPaymentCompletionService({ database: db, maxAttempts: 5 }).record(
        p.paymentTransactionId,
        'succeeded',
      ),
    ).rejects.toMatchObject({ code: 'SIMULATION_NOT_ALLOWED' });
    expect((await db('payment_webhook_events')).length).toBe(0);
  });
  it('rejects signed amount mismatches and accepts late paid IPN after local expiration exactly once', async () => {
    const p = await payment();
    await expect(
      momo.recordPayment(p.paymentTransactionId, {
        resultCode: 0,
        amount: 74000,
        transId: '123',
      }),
    ).rejects.toThrow('MOMO_PAYMENT_MISMATCH');
    clock = new Date(clock.getTime() + 300000);
    expect((await service.get(p.paymentTransactionId))?.data.status).toBe(
      'expired',
    );
    await request(app)
      .post('/api/v1/payments/momo/ipn')
      .send(ipn(p.paymentTransactionId))
      .expect(204);
    expect((await service.get(p.paymentTransactionId))?.data.status).toBe(
      'succeeded',
    );
    expect((await db('payment_webhook_events')).length).toBe(2);
  });
  it('queries an uncertain create rather than creating another charge', async () => {
    const p = await payment();
    send.mockRejectedValueOnce(new Error('timeout'));
    await momo.tick();
    clock = new Date(clock.getTime() + 31000);
    respond({ resultCode: 0, amount: 75000, transId: '123456' });
    await momo.tick();
    expect(String(send.mock.calls[1][0])).toMatch(/\/query$/);
    expect((await service.get(p.paymentTransactionId))?.data.status).toBe(
      'succeeded',
    );
  });
  it('keeps uncertain refunds pending, reconciles the exact refund ID and emits one completion', async () => {
    const p = await payment();
    await momo.recordPayment(p.paymentTransactionId, {
      resultCode: 0,
      amount: 75000,
      transId: '123456',
    });
    const params = {
      paymentId: p.paymentTransactionId,
      callerService: 'core',
      idempotencyKey: 'refund-test',
      input: { reason: 'booking_cancelled' as const },
    };
    const first = await service.refund(params);
    expect(first.response.data.status).toBe('pending');
    send.mockRejectedValueOnce(new Error('timeout'));
    await momo.tick();
    clock = new Date(clock.getTime() + 31000);
    respond({
      resultCode: 0,
      refundTrans: [
        {
          orderId: 'another-refund',
          amount: 75000,
          resultCode: 0,
          transId: '987',
        },
      ],
    });
    await momo.tick();
    expect((await service.refund(params)).response.data.status).toBe('pending');
    clock = new Date(clock.getTime() + 31000);
    respond({
      resultCode: 0,
      refundTrans: [
        {
          orderId: first.response.data.refundId,
          amount: 75000,
          resultCode: 0,
          transId: '987',
        },
      ],
    });
    await momo.tick();
    expect((await service.refund(params)).response.data.status).toBe(
      'succeeded',
    );
    expect(
      (
        await db('payment_webhook_events').where({
          event_type: 'payment.refunded',
        })
      ).length,
    ).toBe(1);
  });
});
