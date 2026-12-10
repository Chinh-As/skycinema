import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import {
  paymentTransactionRequestSchema,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import { createPaymentRouter } from '../services/payment/src/modules/transactions/routes';
import { PaymentError } from '../services/payment/src/modules/transactions/service';
import {
  matchesServiceSecret,
  paymentRequestHash,
} from '../services/payment/src/modules/transactions/security';
const key = 'local-payment-service-secret-change-me';
const input = {
  bookingRef: 'SKC-DEMO-0001',
  amountVnd: 305000,
  currency: 'VND' as const,
  expiresAtIso: new Date(Date.now() + 240000).toISOString(),
  description: 'SkyCinema SKC-DEMO-0001 - 2 ghe',
  idempotencyKey: 'tx-init:SKC-DEMO-0001',
};
const response: PaymentTransactionResponse = {
  data: {
    paymentTransactionId: '00000000-0000-4000-8000-000000000801',
    bookingRef: input.bookingRef,
    amountVnd: input.amountVnd,
    currency: 'VND',
    status: 'pending',
    checkoutUrl: 'http://localhost:8080/payments?bookingRef=SKC-DEMO-0001',
    expiresAtIso: input.expiresAtIso,
  },
};
function setup(secret = key) {
  const service = {
    create: vi.fn(async () => ({ fresh: true, response })),
    get: vi.fn(
      async (): Promise<PaymentTransactionResponse | null> => response,
    ),
  };
  const app = express();
  app.use(express.json());
  app.use('/transactions', createPaymentRouter({ secret, service }));
  return { app, service };
}
describe('Payment contract and auth', () => {
  it('accepts agreed Core payload and trims identifiers', () => {
    expect(
      paymentTransactionRequestSchema.parse({
        ...input,
        bookingRef: ' ' + input.bookingRef + ' ',
      }).bookingRef,
    ).toBe(input.bookingRef);
  });
  it('rejects negative, zero, decimal or out-of-range amounts', () => {
    for (const amountVnd of [-1, 0, 1.5, 2147483648])
      expect(
        paymentTransactionRequestSchema.safeParse({ ...input, amountVnd })
          .success,
      ).toBe(false);
  });
  it('rejects foreign currency and dates without timezone', () => {
    expect(
      paymentTransactionRequestSchema.safeParse({ ...input, currency: 'USD' })
        .success,
    ).toBe(false);
    expect(
      paymentTransactionRequestSchema.safeParse({
        ...input,
        expiresAtIso: '2026-12-07T15:05:00',
      }).success,
    ).toBe(false);
  });
  it('hashes same timestamp instant consistently and detects amount changes', () => {
    const a = { ...input, expiresAtIso: '2026-12-07T08:00:00.000Z' },
      b = { ...input, expiresAtIso: '2026-12-07T15:00:00+07:00' };
    expect(paymentRequestHash(a)).toBe(paymentRequestHash(b));
    expect(paymentRequestHash({ ...a, amountVnd: 1 })).not.toBe(
      paymentRequestHash(a),
    );
  });
  it('does not hash idempotencyKey into business payload', () => {
    expect(paymentRequestHash(input)).toBe(
      paymentRequestHash({ ...input, idempotencyKey: 'another-key' }),
    );
  });
  it('requires matching nonempty service secret', () => {
    expect(matchesServiceSecret(key, key)).toBe(true);
    expect(matchesServiceSecret(undefined, key)).toBe(false);
    expect(matchesServiceSecret('', key)).toBe(false);
    expect(matchesServiceSecret('other', key)).toBe(false);
  });
});
describe('Payment HTTP', () => {
  it('fails closed without service configuration', async () => {
    const { app, service } = setup('');
    expect((await request(app).post('/transactions').send(input)).status).toBe(
      503,
    );
    expect(service.create).not.toHaveBeenCalled();
  });
  it('rejects calls without Core token', async () => {
    const { app } = setup();
    expect((await request(app).post('/transactions').send(input)).status).toBe(
      401,
    );
    expect(
      (
        await request(app).get(
          '/transactions/' + response.data.paymentTransactionId,
        )
      ).status,
    ).toBe(401);
  });
  it('returns 201 for new transaction', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/transactions')
      .set('X-Service-Secret', key)
      .send(input);
    expect(res.status).toBe(201);
    expect(res.body).toEqual(response);
  });
  it('returns 200 for idempotent replay', async () => {
    const { app, service } = setup();
    service.create.mockResolvedValue({ fresh: false, response });
    expect(
      (
        await request(app)
          .post('/transactions')
          .set('X-Service-Secret', key)
          .send(input)
      ).status,
    ).toBe(200);
  });
  it('rejects bad request before service execution', async () => {
    const { app, service } = setup();
    expect(
      (
        await request(app)
          .post('/transactions')
          .set('X-Service-Secret', key)
          .send({ ...input, amountVnd: -1 })
      ).status,
    ).toBe(400);
    expect(service.create).not.toHaveBeenCalled();
  });
  it('reports conflicts with standard safe error', async () => {
    const { app, service } = setup();
    service.create.mockRejectedValue(
      new PaymentError(409, 'IDEMPOTENCY_CONFLICT', 'Conflict'),
    );
    const res = await request(app)
      .post('/transactions')
      .set('X-Service-Secret', key)
      .send(input);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });
  it('validates IDs and returns 404 when absent', async () => {
    const { app, service } = setup();
    expect(
      (await request(app).get('/transactions/bad').set('X-Service-Secret', key))
        .status,
    ).toBe(400);
    service.get.mockResolvedValue(null);
    expect(
      (
        await request(app)
          .get('/transactions/' + response.data.paymentTransactionId)
          .set('X-Service-Secret', key)
      ).status,
    ).toBe(404);
  });
  it('returns internal transaction details', async () => {
    const { app } = setup();
    expect(
      (
        await request(app)
          .get('/transactions/' + response.data.paymentTransactionId)
          .set('X-Service-Secret', key)
      ).body,
    ).toEqual(response);
  });
});
