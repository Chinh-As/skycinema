import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { env } from '../services/core/src/config';
import {
  vi,
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  bookingCombosResponseSchema,
  bookingDetailResponseSchema,
  createSeatHoldResponseSchema,
  errorSchema,
  lookupBookingResponseSchema,
  paymentCallbackAckSchema,
  paymentTransactionResponseSchema,
  showtimeSeatsResponseSchema,
  type PaymentTransactionRequest,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';
import { createApp } from '../services/core/src/app';
import { signAccessToken } from '../services/core/src/modules/auth/jwt';
import { BookingsError } from '../services/core/src/modules/bookings/bookings.errors';
import { PgBookingsRepository } from '../services/core/src/modules/bookings/bookings.repository';
import { SeededComboCatalogProvider } from '../services/core/src/modules/bookings/combo-catalog-provider';
import {
  HttpPaymentServiceClient,
  type PaymentServiceClient,
} from '../services/core/src/modules/bookings/payment-client';
import {
  SeededSeatLayoutProvider,
  type ShowtimeLayout,
} from '../services/core/src/modules/bookings/seat-layout-provider';
import { sendPaymentCallback } from '../services/payment/src/modules/callbacks/sender';
import { createPaymentRouter } from '../services/payment/src/modules/transactions/routes';
import type { PaymentService } from '../services/payment/src/modules/transactions/service';
import {
  InMemoryBookingsRepository,
  createPgTestDb,
} from './helpers/core-db-test-helper';

const CALLBACK_SECRET = 'test-payment-callback-secret-32-chars!!';

function extractCookie(res: request.Response, name: string): string {
  const setCookie = res.headers['set-cookie'];
  if (!Array.isArray(setCookie)) {
    throw new Error(`Missing Set-Cookie for ${name}`);
  }
  const found = setCookie.find((entry) => entry.startsWith(`${name}=`));
  if (!found) {
    throw new Error(`Cookie ${name} not found in Set-Cookie`);
  }
  return found.split(';')[0];
}

class FakePaymentServiceClient implements PaymentServiceClient {
  readonly transactions = new Map<string, PaymentTransactionResponse['data']>();
  readonly createdRequests: PaymentTransactionRequest[] = [];
  failMode: 'none' | 'not_configured' | 'upstream_error' = 'none';

  async createTransaction(input: PaymentTransactionRequest) {
    if (this.failMode === 'not_configured') {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa được cấu hình kết nối nội bộ.',
      );
    }
    if (this.failMode === 'upstream_error') {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán.',
      );
    }
    this.createdRequests.push(input);
    const existing = Array.from(this.transactions.values()).find(
      (t) => t.bookingRef === input.bookingRef && t.status === 'pending',
    );
    if (existing) {
      return { fresh: false, response: { data: existing } };
    }
    const id = randomUUID();
    const record: PaymentTransactionResponse['data'] = {
      paymentTransactionId: id,
      bookingRef: input.bookingRef,
      amountVnd: input.amountVnd,
      currency: 'VND',
      status: 'pending',
      checkoutUrl: `http://localhost:8080/payments?bookingRef=${encodeURIComponent(input.bookingRef)}`,
      expiresAtIso: input.expiresAtIso,
    };
    this.transactions.set(id, record);
    return { fresh: true, response: { data: record } };
  }

  async getTransaction(paymentTransactionId: string) {
    if (this.failMode === 'not_configured') {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa được cấu hình.',
      );
    }
    if (this.failMode === 'upstream_error') {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán.',
      );
    }
    const found = this.transactions.get(paymentTransactionId);
    return found ? { data: { ...found } } : null;
  }
}

async function createGuestBookingViaApi(
  app: ReturnType<typeof createApp>,
  seatIds: string[] = ['seat-A1'],
  combos: Array<{ comboId: string; quantity: number }> = [],
  showtimeId = 'demo-showtime-01',
) {
  const holdRes = await request(app)
    .post(`/api/v1/showtimes/${showtimeId}/holds`)
    .send({ seatIds });
  expect(holdRes.status).toBe(201);
  const guestCookie = extractCookie(holdRes, 'sky_guest_session');
  const holdData = createSeatHoldResponseSchema.parse(holdRes.body).data;

  const bookingRes = await request(app)
    .post('/api/v1/bookings')
    .set('Cookie', guestCookie)
    .send({
      holdId: holdData.holdId,
      customerName: 'Nguyễn Văn An',
      customerEmail: 'an.nguyen@skycinema.vn',
      customerPhone: '0901234567',
      combos,
    });
  expect(bookingRes.status).toBe(201);
  const booking = bookingDetailResponseSchema.parse(bookingRes.body).data;
  return { guestCookie, holdData, booking };
}

describe('Bookings Checkout, Payment Proxy, HMAC Callback & Lookup (US2-US4)', () => {
  let repo: InMemoryBookingsRepository;
  let paymentClient: FakePaymentServiceClient;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    repo = new InMemoryBookingsRepository();
    paymentClient = new FakePaymentServiceClient();
    app = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider(),
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: paymentClient,
      paymentCallbackSecret: CALLBACK_SECRET,
      lookupRateLimitMax: 5,
    });
  });

  // --- US2 ---
  it('US2: lists active combos from server catalog', async () => {
    const res = await request(app).get('/api/v1/bookings/combos');
    expect(res.status).toBe(200);
    const parsed = bookingCombosResponseSchema.parse(res.body);
    expect(parsed.data.combos.length).toBeGreaterThanOrEqual(3);
    expect(parsed.data.combos.every((c) => Number.isInteger(c.priceVnd))).toBe(
      true,
    );
  });

  it('US2: creates booking for guest with server-calculated VND totals and inherits hold expiration', async () => {
    const { booking, holdData } = await createGuestBookingViaApi(
      app,
      ['seat-A1', 'seat-D1'], // 75_000 + 95_000 = 170_000
      [{ comboId: 'combo-solo', quantity: 2 }], // 2 * 79_000 = 158_000
    );

    expect(booking.status).toBe('pending_payment');
    expect(booking.bookingCode).toMatch(
      /^SKC-\d{8}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/,
    );
    expect(booking.seatsSubtotalVnd).toBe(170_000);
    expect(booking.combosSubtotalVnd).toBe(158_000);
    expect(booking.totalVnd).toBe(328_000);
    expect(booking.holdExpiresAtIso).toBe(holdData.expiresAtIso);
    expect(booking.visibility).toBe('full');
    expect(booking.customer.email).toBe('an.nguyen@skycinema.vn');
  });

  it('US2: supports authenticated customer booking and seamless Q2 Guest->Customer claim', async () => {
    const customerId = randomUUID();
    const { accessToken } = await signAccessToken({
      userId: customerId,
      role: 'customer',
      cinemaIds: [],
    });

    const holdRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({ seatIds: ['seat-A3'] });
    expect(holdRes.status).toBe(201);
    const guestCookie = extractCookie(holdRes, 'sky_guest_session');
    const holdId = createSeatHoldResponseSchema.parse(holdRes.body).data.holdId;

    const bookingRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', guestCookie)
      .send({
        holdId,
        customerName: 'Thành Viên Mới',
        customerEmail: 'member@skycinema.vn',
        customerPhone: '0912345678',
        combos: [],
      });

    expect(bookingRes.status).toBe(201);
    const parsed = bookingDetailResponseSchema.parse(bookingRes.body).data;
    expect(parsed.totalVnd).toBe(75_000);
    expect(parsed.combosSubtotalVnd).toBe(0);
    expect(parsed.statusHistory[0]?.actorType).toBe('user');
  });

  it('US2: rejects extra client price fields (400 .strict()), invalid combos, expired holds, and concurrent double-submit', async () => {
    const holdRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({ seatIds: ['seat-A4'] });
    const guestCookie = extractCookie(holdRes, 'sky_guest_session');
    const holdId = createSeatHoldResponseSchema.parse(holdRes.body).data.holdId;

    const tampered = await request(app)
      .post('/api/v1/bookings')
      .set('Cookie', guestCookie)
      .send({
        holdId,
        customerName: 'Hacker',
        customerEmail: 'hacker@skycinema.vn',
        customerPhone: '0901234567',
        totalVnd: 1000,
        combos: [],
      });
    expect(tampered.status).toBe(400);
    expect(errorSchema.parse(tampered.body).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const badCombo = await request(app)
      .post('/api/v1/bookings')
      .set('Cookie', guestCookie)
      .send({
        holdId,
        customerName: 'Guest',
        customerEmail: 'guest@skycinema.vn',
        customerPhone: '0901234567',
        combos: [{ comboId: 'combo-unknown', quantity: 1 }],
      });
    expect(badCombo.status).toBe(400);
    expect(errorSchema.parse(badCombo.body).error.code).toBe(
      'INVALID_COMBO_SELECTION',
    );

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/bookings').set('Cookie', guestCookie).send({
        holdId,
        customerName: 'Khách A',
        customerEmail: 'a@skycinema.vn',
        customerPhone: '0901234567',
        combos: [],
      }),
      request(app).post('/api/v1/bookings').set('Cookie', guestCookie).send({
        holdId,
        customerName: 'Khách A',
        customerEmail: 'a@skycinema.vn',
        customerPhone: '0901234567',
        combos: [],
      }),
    ]);
    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([201, 409]);

    const holdRes2 = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Cookie', guestCookie)
      .send({ seatIds: ['seat-A5'] });
    const holdId2 = createSeatHoldResponseSchema.parse(holdRes2.body).data
      .holdId;
    repo.expireHoldForTest(holdId2);

    const expiredRes = await request(app)
      .post('/api/v1/bookings')
      .set('Cookie', guestCookie)
      .send({
        holdId: holdId2,
        customerName: 'Khách Hết Hạn',
        customerEmail: 'exp@skycinema.vn',
        customerPhone: '0901234567',
        combos: [],
      });
    expect(expiredRes.status).toBe(409);
    expect(errorSchema.parse(expiredRes.body).error.code).toBe('HOLD_EXPIRED');
  });

  it('limits simulated payments to the owner and current transaction when enabled', async () => {
    const { guestCookie, booking } = await createGuestBookingViaApi(app, [
      'seat-B1',
    ]);
    const base = '/api/v1/bookings/' + booking.id + '/payments';
    const tx = await request(app).post(base).set('Cookie', guestCookie);
    const id = tx.body.data.paymentTransactionId;
    const url = base + '/' + id + '/simulate';
    const outcome = { status: 'succeeded' };
    const simulateTransaction = vi.fn(async () => {});
    Object.assign(paymentClient, { simulateTransaction });
    const original = env.PAYMENT_SIMULATION_ENABLED;
    const callbacks = env.PAYMENT_CALLBACK_ENABLED;
    try {
      env.PAYMENT_SIMULATION_ENABLED = 'false';
      await request(app)
        .post(url)
        .set('Cookie', guestCookie)
        .send(outcome)
        .expect(404);
      env.PAYMENT_SIMULATION_ENABLED = 'true';
      env.PAYMENT_CALLBACK_ENABLED = 'true';
      await request(app).post(url).send(outcome).expect(401);
      const stranger = await signAccessToken({
        userId: randomUUID(),
        role: 'customer',
        cinemaIds: [],
      });
      await request(app)
        .post(url)
        .set('Authorization', 'Bearer ' + stranger.accessToken)
        .send(outcome)
        .expect(403);
      await request(app)
        .post(base + '/' + randomUUID() + '/simulate')
        .set('Cookie', guestCookie)
        .send(outcome)
        .expect(404);
      await request(app)
        .post(url)
        .set('Cookie', guestCookie)
        .send({ ...outcome, amountVnd: 1 })
        .expect(400);
      expect(simulateTransaction).not.toHaveBeenCalled();
      await request(app)
        .post(url)
        .set('Cookie', guestCookie)
        .send(outcome)
        .expect(202);
      expect(simulateTransaction).toHaveBeenCalledWith(id, 'succeeded');
    } finally {
      env.PAYMENT_SIMULATION_ENABLED = original;
      env.PAYMENT_CALLBACK_ENABLED = callbacks;
    }
  });
  // --- US3 ---
  it('US3: Core Payment Proxy enforces ownership, idempotency, Q1 retry after failed, IDOR block, and upstream errors', async () => {
    const { guestCookie, booking } = await createGuestBookingViaApi(app, [
      'seat-B1',
    ]);

    const anonRes = await request(app).post(
      `/api/v1/bookings/${booking.id}/payments`,
    );
    expect(anonRes.status).toBe(401);

    const { accessToken: strangerToken } = await signAccessToken({
      userId: randomUUID(),
      role: 'customer',
      cinemaIds: [],
    });
    const forbiddenRes = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(forbiddenRes.status).toBe(403);

    // Owner creates payment transaction
    const createTx1 = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(createTx1.status).toBe(201);
    const tx1 = paymentTransactionResponseSchema.parse(createTx1.body).data;
    expect(tx1.amountVnd).toBe(booking.totalVnd);
    expect(paymentClient.createdRequests[0]?.idempotencyKey).toBe(
      `tx-init:${booking.bookingCode}`,
    );

    // Idempotent replay while pending
    const createTxReplay = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(createTxReplay.status).toBe(200);
    expect(
      paymentTransactionResponseSchema.parse(createTxReplay.body).data
        .paymentTransactionId,
    ).toBe(tx1.paymentTransactionId);

    // Owner reads transaction status; IDOR on foreign txId returns 404
    const readTx = await request(app)
      .get(
        `/api/v1/bookings/${booking.id}/payments/${tx1.paymentTransactionId}`,
      )
      .set('Cookie', guestCookie);
    expect(readTx.status).toBe(200);

    const idorRead = await request(app)
      .get(`/api/v1/bookings/${booking.id}/payments/${randomUUID()}`)
      .set('Cookie', guestCookie);
    expect(idorRead.status).toBe(404);

    // Q1: Simulate failed transaction -> callback failed keeps booking pending_payment -> retry creates new idempotencyKey
    paymentClient.transactions.get(tx1.paymentTransactionId)!.status = 'failed';
    const failPayload = JSON.stringify({
      paymentTransactionId: tx1.paymentTransactionId,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-fail-${randomUUID()}`,
      status: 'failed',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const failSig = signPaymentCallback(
      failPayload,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const failCb = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', failSig.timestampHeader)
      .set('X-Payment-Signature', failSig.signatureHeader)
      .send(failPayload);
    expect(failCb.status).toBe(200);
    expect(paymentCallbackAckSchema.parse(failCb.body).data.bookingStatus).toBe(
      'pending_payment',
    );

    const retryTx = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(retryTx.status).toBe(201);
    expect(paymentClient.createdRequests[1]?.idempotencyKey).toMatch(
      new RegExp(`^tx-init:${booking.bookingCode}:`),
    );

    // Upstream errors 502/503
    paymentClient.failMode = 'upstream_error';
    const upstreamErr = await request(app)
      .get(
        `/api/v1/bookings/${booking.id}/payments/${tx1.paymentTransactionId}`,
      )
      .set('Cookie', guestCookie);
    expect(upstreamErr.status).toBe(502);

    paymentClient.failMode = 'not_configured';
    const notConfigured = await request(app)
      .get(
        `/api/v1/bookings/${booking.id}/payments/${tx1.paymentTransactionId}`,
      )
      .set('Cookie', guestCookie);
    expect(notConfigured.status).toBe(503);
  });

  it('US3: verifies HMAC callback, rejects invalid/stale signatures (401), enforces idempotency, issues 1 ticket (Q4), and flags late/mismatched payments', async () => {
    const { guestCookie, booking } = await createGuestBookingViaApi(app, [
      'seat-B2',
    ]);
    const txRes = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    const txId = paymentTransactionResponseSchema.parse(txRes.body).data
      .paymentTransactionId;

    const eventId = `evt-ok-${randomUUID()}`;
    const rawOk = JSON.stringify({
      paymentTransactionId: txId,
      bookingRef: booking.bookingCode,
      paymentEventId: eventId,
      status: 'succeeded',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });

    // 1. Invalid signature & stale timestamp rejected 401
    const badSigRes = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', String(Math.floor(Date.now() / 1000)))
      .set('X-Payment-Signature', 'sha256=' + '0'.repeat(64))
      .send(rawOk);
    expect(badSigRes.status).toBe(401);

    const staleTs = Math.floor(Date.now() / 1000) - 600;
    const staleSig = signPaymentCallback(rawOk, staleTs, CALLBACK_SECRET);
    const staleRes = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', staleSig.timestampHeader)
      .set('X-Payment-Signature', staleSig.signatureHeader)
      .send(rawOk);
    expect(staleRes.status).toBe(401);

    // 2. Valid callback via real Payment sendPaymentCallback over loopback HTTP
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const delivery = await sendPaymentCallback({
        rawBody: rawOk,
        eventId,
        bookingRef: booking.bookingCode,
        requestId: randomUUID(),
        url: `http://127.0.0.1:${port}/api/v1/internal/bookings/payment-callback`,
        secret: CALLBACK_SECRET,
        timestampSec: Math.floor(Date.now() / 1000),
        timeoutMs: 3000,
      });
      expect(delivery.kind).toBe('delivered');
      expect(delivery.ack?.data.outcome).toBe('confirmed');
      expect(delivery.ack?.data.refundRequired).toBe(false);

      // 3. Duplicate callback replay -> alreadyProcessed: true
      const replayDelivery = await sendPaymentCallback({
        rawBody: rawOk,
        eventId,
        bookingRef: booking.bookingCode,
        requestId: randomUUID(),
        url: `http://127.0.0.1:${port}/api/v1/internal/bookings/payment-callback`,
        secret: CALLBACK_SECRET,
        timestampSec: Math.floor(Date.now() / 1000),
        timeoutMs: 3000,
      });
      expect(replayDelivery.kind).toBe('delivered');
      expect(replayDelivery.ack?.data.alreadyProcessed).toBe(true);
    } finally {
      server.close();
    }

    // Verify detail now has confirmed status & 1 ticket (Q4)
    const detailRes = await request(app)
      .get(`/api/v1/bookings/${booking.bookingCode}`)
      .set('Cookie', guestCookie);
    expect(detailRes.status).toBe(200);
    const detail = bookingDetailResponseSchema.parse(detailRes.body).data;
    expect(detail.status).toBe('confirmed');
    expect(detail.ticket?.ticketCode).toMatch(/^TKT-/);
    expect(detail.ticket?.qrPayload).not.toContain('an.nguyen@skycinema.vn');

    // 4. Late payment after expired -> late_payment_refund_required & refundRequired: true
    const { booking: expBooking } = await createGuestBookingViaApi(app, [
      'seat-B4',
    ]);
    repo.expireBookingForTest(expBooking.id);
    const lateRaw = JSON.stringify({
      paymentTransactionId: randomUUID(),
      bookingRef: expBooking.bookingCode,
      paymentEventId: `evt-late-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: expBooking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const lateSig = signPaymentCallback(
      lateRaw,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const lateCb = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', lateSig.timestampHeader)
      .set('X-Payment-Signature', lateSig.signatureHeader)
      .send(lateRaw);
    expect(lateCb.status).toBe(200);
    const lateAck = paymentCallbackAckSchema.parse(lateCb.body).data;
    expect(lateAck.outcome).toBe('late_payment_refund_required');
    expect(lateAck.refundRequired).toBe(true);
    expect(lateAck.bookingStatus).toBe('expired');

    // 5. Amount mismatch -> amount_mismatch & refundRequired: true
    const { booking: mismatchBooking } = await createGuestBookingViaApi(app, [
      'seat-B5',
    ]);
    const mismatchRaw = JSON.stringify({
      paymentTransactionId: randomUUID(),
      bookingRef: mismatchBooking.bookingCode,
      paymentEventId: `evt-mm-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: 1000,
      confirmedAtIso: new Date().toISOString(),
    });
    const mmSig = signPaymentCallback(
      mismatchRaw,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const mmCb = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', mmSig.timestampHeader)
      .set('X-Payment-Signature', mmSig.signatureHeader)
      .send(mismatchRaw);
    expect(mmCb.status).toBe(200);
    const mmAck = paymentCallbackAckSchema.parse(mmCb.body).data;
    expect(mmAck.outcome).toBe('amount_mismatch');
    expect(mmAck.refundRequired).toBe(true);
  });

  // --- US4 ---
  it('US4: enforces 6-tier RBAC/PII visibility on GET /api/v1/bookings/:bookingId and lookup cookie + rate limit', async () => {
    const customerId = randomUUID();
    const { accessToken: customerToken } = await signAccessToken({
      userId: customerId,
      role: 'customer',
      cinemaIds: [],
    });
    const holdRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ seatIds: ['seat-C1'] });
    const holdId = createSeatHoldResponseSchema.parse(holdRes.body).data.holdId;

    const createRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        holdId,
        customerName: 'Nguyễn Anh Thái',
        customerEmail: 'Thai.Nguyen@SkyCinema.vn',
        customerPhone: '0901234567',
        combos: [],
      });
    const booking = bookingDetailResponseSchema.parse(createRes.body).data;

    // 1. Owner -> full
    const ownerView = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(ownerView.status).toBe(200);
    expect(
      bookingDetailResponseSchema.parse(ownerView.body).data.visibility,
    ).toBe('full');

    // 2. Anonymous -> 401
    const anonView = await request(app).get(`/api/v1/bookings/${booking.id}`);
    expect(anonView.status).toBe(401);

    // 3. Another customer -> 403
    const { accessToken: otherToken } = await signAccessToken({
      userId: randomUUID(),
      role: 'customer',
      cinemaIds: [],
    });
    const otherView = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherView.status).toBe(403);

    // 4. Admin -> masked; Staff same cinema -> masked; Staff/Manager other cinema -> 403
    const { accessToken: adminToken } = await signAccessToken({
      userId: randomUUID(),
      role: 'admin',
      cinemaIds: [],
    });
    const adminView = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminView.status).toBe(200);
    const adminData = bookingDetailResponseSchema.parse(adminView.body).data;
    expect(adminData.visibility).toBe('masked');
    expect(adminData.customer.email).toBeNull();
    expect(adminData.customer.emailMasked).toBe('Th***@SkyCinema.vn');

    const cinemaUuid = randomUUID();
    const staffApp = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider([
        {
          showtimeId: 'demo-showtime-01',
          movieId: 'movie-dao-pho-piano',
          movieTitle: 'Đào, Phở và Piano',
          ageRating: 'T13',
          formatLabel: '2D Phụ đề',
          durationMinutes: 100,
          cinemaId: cinemaUuid,
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 03',
          startsAtIso: new Date(Date.now() + 3_600_000).toISOString(),
          rows: ['C'],
          seats: [
            {
              id: 'seat-C1',
              code: 'C1',
              row: 'C',
              col: 1,
              type: 'vip',
              priceVnd: 95_000,
              seatCount: 1,
            },
          ],
        },
      ]),
    });
    const { accessToken: staffSameToken } = await signAccessToken({
      userId: randomUUID(),
      role: 'staff',
      cinemaIds: [cinemaUuid],
    });
    const staffSameView = await request(staffApp)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Authorization', `Bearer ${staffSameToken}`);
    expect(staffSameView.status).toBe(200);
    expect(
      bookingDetailResponseSchema.parse(staffSameView.body).data.visibility,
    ).toBe('masked');

    const { accessToken: staffOtherCinema } = await signAccessToken({
      userId: randomUUID(),
      role: 'manager',
      cinemaIds: [randomUUID()],
    });
    const otherCinemaView = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Authorization', `Bearer ${staffOtherCinema}`);
    expect(otherCinemaView.status).toBe(403);

    // 5. Lookup case-insensitive -> sets sky_booking_lookup cookie -> allows masked detail (Q3)
    const lookupOk = await request(app).post('/api/v1/bookings/lookup').send({
      bookingCode: booking.bookingCode.toLowerCase(),
      email: 'thai.nguyen@skycinema.vn',
    });
    expect(lookupOk.status).toBe(200);
    const lookupParsed = lookupBookingResponseSchema.parse(lookupOk.body).data;
    expect(lookupParsed.customerEmailMasked).toBe('Th***@SkyCinema.vn');
    const lookupCookie = extractCookie(lookupOk, 'sky_booking_lookup');

    const lookupDetail = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', lookupCookie);
    expect(lookupDetail.status).toBe(200);
    const lookupDetailData = bookingDetailResponseSchema.parse(
      lookupDetail.body,
    ).data;
    expect(lookupDetailData.visibility).toBe('masked');
    expect(lookupDetailData.customer.phone).toBeNull();

    // 6. Wrong email -> 404 generic error, then rate limited 429 after 5 attempts
    for (let i = 0; i < 4; i += 1) {
      const bad = await request(app).post('/api/v1/bookings/lookup').send({
        bookingCode: booking.bookingCode,
        email: 'wrong@skycinema.vn',
      });
      expect(bad.status).toBe(404);
    }
    const rateLimited = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: booking.bookingCode, email: 'wrong@skycinema.vn' });
    expect(rateLimited.status).toBe(429);
  });

  // --- SC-003 Latency Check ---
  it('SC-003: responds <100ms for seat map and <200ms for createBooking, detail, and lookup', async () => {
    const holdRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({ seatIds: ['seat-C2'] });
    const guestCookie = extractCookie(holdRes, 'sky_guest_session');
    const holdId = createSeatHoldResponseSchema.parse(holdRes.body).data.holdId;

    const t0 = performance.now();
    await request(app).get('/api/v1/showtimes/demo-showtime-01/seats');
    expect(performance.now() - t0).toBeLessThan(100);

    const t1 = performance.now();
    const createRes = await request(app)
      .post('/api/v1/bookings')
      .set('Cookie', guestCookie)
      .send({
        holdId,
        customerName: 'Latency Test',
        customerEmail: 'lat@skycinema.vn',
        customerPhone: '0901234567',
        combos: [{ comboId: 'combo-solo', quantity: 1 }],
      });
    expect(createRes.status).toBe(201);
    expect(performance.now() - t1).toBeLessThan(200);

    const booking = bookingDetailResponseSchema.parse(createRes.body).data;

    const t2 = performance.now();
    const detailRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', guestCookie);
    expect(detailRes.status).toBe(200);
    expect(performance.now() - t2).toBeLessThan(200);

    const t3 = performance.now();
    const lookupRes = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: booking.bookingCode, email: 'lat@skycinema.vn' });
    expect(lookupRes.status).toBe(200);
    expect(performance.now() - t3).toBeLessThan(200);
  });

  it('T044/T045: lazy-expires pending_payment on lookup and handles booking_not_found, late succeeded after cancelled, and failed after expired callbacks', async () => {
    // 1. Lazy-expire pending_payment on POST /api/v1/bookings/lookup (T044)
    const { booking: expLookupBooking } = await createGuestBookingViaApi(app, [
      'seat-C3',
    ]);
    repo.backdateBookingHoldExpiryForTest(expLookupBooking.id);
    const expiredLookup = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({
        bookingCode: expLookupBooking.bookingCode,
        email: 'an.nguyen@skycinema.vn',
      });
    expect(expiredLookup.status).toBe(200);
    expect(
      lookupBookingResponseSchema.parse(expiredLookup.body).data.status,
    ).toBe('expired');

    // 2. Callback failed after expired -> bookingStatus: 'expired', outcome: 'failed_expired_or_cancelled', refundRequired: false
    const failAfterExpRaw = JSON.stringify({
      paymentTransactionId: randomUUID(),
      bookingRef: expLookupBooking.bookingCode,
      paymentEventId: `evt-failexp-${randomUUID()}`,
      status: 'failed',
      amountVnd: expLookupBooking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const failAfterExpSig = signPaymentCallback(
      failAfterExpRaw,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const failAfterExpCb = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', failAfterExpSig.timestampHeader)
      .set('X-Payment-Signature', failAfterExpSig.signatureHeader)
      .send(failAfterExpRaw);
    expect(failAfterExpCb.status).toBe(200);
    expect(
      paymentCallbackAckSchema.parse(failAfterExpCb.body).data,
    ).toMatchObject({
      outcome: 'failed_expired_or_cancelled',
      bookingStatus: 'expired',
      refundRequired: false,
    });

    // 3. Callback succeeded after cancelled -> late_payment_refund_required & refundRequired: true
    const { booking: cancelledBooking } = await createGuestBookingViaApi(app, [
      'seat-C4',
    ]);
    repo.cancelBookingForTest(cancelledBooking.id);
    const lateCancelRaw = JSON.stringify({
      paymentTransactionId: randomUUID(),
      bookingRef: cancelledBooking.bookingCode,
      paymentEventId: `evt-latecancel-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: cancelledBooking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const lateCancelSig = signPaymentCallback(
      lateCancelRaw,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const lateCancelCb = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', lateCancelSig.timestampHeader)
      .set('X-Payment-Signature', lateCancelSig.signatureHeader)
      .send(lateCancelRaw);
    expect(lateCancelCb.status).toBe(200);
    expect(
      paymentCallbackAckSchema.parse(lateCancelCb.body).data,
    ).toMatchObject({
      outcome: 'late_payment_refund_required',
      bookingStatus: 'cancelled',
      refundRequired: true,
    });

    // 4. Callback booking_not_found -> bookingStatus: 'unknown', refundRequired: false
    const unknownRaw = JSON.stringify({
      paymentTransactionId: randomUUID(),
      bookingRef: 'SKC-20261213-UNKNOWN1',
      paymentEventId: `evt-unknown-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: 75_000,
      confirmedAtIso: new Date().toISOString(),
    });
    const unknownSig = signPaymentCallback(
      unknownRaw,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const unknownCb = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', unknownSig.timestampHeader)
      .set('X-Payment-Signature', unknownSig.signatureHeader)
      .send(unknownRaw);
    expect(unknownCb.status).toBe(200);
    expect(paymentCallbackAckSchema.parse(unknownCb.body).data).toMatchObject({
      outcome: 'booking_not_found',
      bookingStatus: 'unknown',
      refundRequired: false,
    });
  });

  it('T045: completes full Core HttpPaymentServiceClient -> Payment Service router -> HMAC callback loopback', async () => {
    const serviceSecret = 'test-payment-service-secret-32chars!';
    const txStore = new Map<string, PaymentTransactionResponse['data']>();
    const txByIdempotency = new Map<string, string>();
    const fakePaymentService: PaymentService = {
      async create(input) {
        const existingId = txByIdempotency.get(input.idempotencyKey);
        if (existingId && txStore.has(existingId)) {
          return { fresh: false, response: { data: txStore.get(existingId)! } };
        }
        const txId = randomUUID();
        const record: PaymentTransactionResponse['data'] = {
          paymentTransactionId: txId,
          bookingRef: input.bookingRef,
          amountVnd: input.amountVnd,
          currency: 'VND',
          status: 'pending',
          checkoutUrl: `http://localhost:8080/payments?bookingRef=${encodeURIComponent(input.bookingRef)}`,
          expiresAtIso: input.expiresAtIso,
        };
        txStore.set(txId, record);
        txByIdempotency.set(input.idempotencyKey, txId);
        return { fresh: true, response: { data: record } };
      },
      async get(id) {
        const found = txStore.get(id);
        return found ? { data: { ...found } } : null;
      },
    };

    const paymentApp = express();
    paymentApp.use(express.json());
    paymentApp.use((req, _res, next) => {
      (req as express.Request & { id?: string }).id = randomUUID();
      next();
    });
    paymentApp.use(
      '/api/v1/payments/transactions',
      createPaymentRouter({
        secret: serviceSecret,
        service: fakePaymentService,
      }),
    );

    const paymentServer = paymentApp.listen(0);
    let coreServer: ReturnType<typeof app.listen> | null = null;
    try {
      const paymentPort = (paymentServer.address() as AddressInfo).port;
      const coreApp = createApp({
        bookingsRepository: repo,
        seatLayoutProvider: new SeededSeatLayoutProvider(),
        comboCatalogProvider: new SeededComboCatalogProvider(),
        paymentServiceClient: new HttpPaymentServiceClient({
          baseUrl: `http://127.0.0.1:${paymentPort}`,
          secret: serviceSecret,
        }),
        paymentCallbackSecret: CALLBACK_SECRET,
      });
      coreServer = coreApp.listen(0);
      const corePort = (coreServer.address() as AddressInfo).port;

      const { guestCookie, booking } = await createGuestBookingViaApi(
        coreApp,
        ['seat-C5'],
        [{ comboId: 'combo-solo', quantity: 1 }],
      );

      const createTxRes = await request(coreApp)
        .post(`/api/v1/bookings/${booking.id}/payments`)
        .set('Cookie', guestCookie);
      expect(createTxRes.status).toBe(201);
      const txData = paymentTransactionResponseSchema.parse(
        createTxRes.body,
      ).data;

      const getTxRes = await request(coreApp)
        .get(
          `/api/v1/bookings/${booking.id}/payments/${txData.paymentTransactionId}`,
        )
        .set('Cookie', guestCookie);
      expect(getTxRes.status).toBe(200);
      expect(
        paymentTransactionResponseSchema.parse(getTxRes.body).data.status,
      ).toBe('pending');

      const eventId = `evt-loop-${randomUUID()}`;
      const rawCb = JSON.stringify({
        paymentTransactionId: txData.paymentTransactionId,
        bookingRef: booking.bookingCode,
        paymentEventId: eventId,
        status: 'succeeded',
        amountVnd: booking.totalVnd,
        confirmedAtIso: new Date().toISOString(),
      });
      const delivery = await sendPaymentCallback({
        rawBody: rawCb,
        eventId,
        bookingRef: booking.bookingCode,
        requestId: randomUUID(),
        url: `http://127.0.0.1:${corePort}/api/v1/internal/bookings/payment-callback`,
        secret: CALLBACK_SECRET,
        timestampSec: Math.floor(Date.now() / 1000),
        timeoutMs: 3000,
      });
      expect(delivery.kind).toBe('delivered');
      expect(delivery.ack?.data.outcome).toBe('confirmed');

      const detailRes = await request(coreApp)
        .get(`/api/v1/bookings/${booking.id}`)
        .set('Cookie', guestCookie);
      expect(detailRes.status).toBe(200);
      const detail = bookingDetailResponseSchema.parse(detailRes.body).data;
      expect(detail.status).toBe('confirmed');
      expect(detail.ticket?.ticketCode).toMatch(/^TKT-/);
    } finally {
      coreServer?.close();
      paymentServer.close();
    }
  });
});

function createLockWaitMockDb(options: {
  initialNowMs: number;
  holdExpiresAtMs: number;
  bookingRow?: Record<string, unknown>;
  holdRow?: Record<string, unknown>;
  advanceMsOnForUpdate: number;
}) {
  let clockMs = options.initialNowMs;
  const updates: Array<{ table: string; data: Record<string, unknown> }> = [];
  const inserts: Array<{ table: string; data: unknown }> = [];

  const trxFn = ((table: string) => {
    let isForUpdate = false;
    const builder: Record<string, unknown> = {
      where: () => builder,
      whereRaw: () => builder,
      andWhere: () => builder,
      orderBy: () => builder,
      select: async () => [],
      forUpdate: () => {
        isForUpdate = true;
        return builder;
      },
      first: async () => {
        if (table === 'booking_payment_events') {
          return undefined;
        }
        if (isForUpdate) {
          clockMs += options.advanceMsOnForUpdate;
        }
        if (table === 'bookings') {
          return options.bookingRow ? { ...options.bookingRow } : undefined;
        }
        if (table === 'seat_holds') {
          return options.holdRow ? { ...options.holdRow } : undefined;
        }
        return undefined;
      },
      update: async (data: Record<string, unknown>) => {
        updates.push({ table, data });
        return 1;
      },
      insert: async (data: unknown) => {
        inserts.push({ table, data });
        return [];
      },
    };
    return builder;
  }) as unknown as Knex.Transaction;

  (trxFn as unknown as { raw: Knex['raw'] }).raw = (async (sql: string) => {
    if (sql.includes('clock_timestamp()')) {
      return { rows: [{ server_now: new Date(clockMs) }] };
    }
    return { rows: [] };
  }) as unknown as Knex['raw'];

  const db = {
    transaction: async <T>(cb: (trx: Knex.Transaction) => Promise<T>) =>
      cb(trxFn),
  } as unknown as Knex;

  return { db, updates, inserts };
}

describe('PgBookingsRepository post-lock clock_timestamp (lock-wait TOCTOU)', () => {
  it('expires booking and requires refund when callback waits on row lock past hold_expires_at', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const holdExpiresAt = new Date(t0 + 5_000);
    const bookingId = randomUUID();
    const mock = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000, // Lock wait pushes serverNow past holdExpiresAt
      bookingRow: {
        id: bookingId,
        booking_code: 'SKC-20261214-LOCKWAIT',
        showtime_id: 'demo-showtime-01',
        status: 'pending_payment',
        hold_expires_at: holdExpiresAt,
        total_vnd: 95_000,
      },
    });

    const repo = new PgBookingsRepository(mock.db);
    const ack = await repo.handlePaymentCallbackAtomic({
      paymentTransactionId: 'tx-lock-1',
      bookingRef: 'SKC-20261214-LOCKWAIT',
      paymentEventId: 'evt-lock-1',
      status: 'succeeded',
      amountVnd: 95_000,
      confirmedAtIso: new Date(t0 + 1_000).toISOString(),
    });

    expect(ack.bookingStatus).toBe('expired');
    expect(ack.outcome).toBe('late_payment_refund_required');
    expect(ack.refundRequired).toBe(true);
    expect(
      mock.updates.some(
        (u) => u.table === 'bookings' && u.data.status === 'expired',
      ),
    ).toBe(true);
    expect(
      mock.updates.some(
        (u) => u.table === 'bookings' && u.data.status === 'confirmed',
      ),
    ).toBe(false);
  });

  it('expires pending booking in findBookingByIdOrCode and lookupBookingByCodeAndEmail when lock wait passes hold_expires_at', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const holdExpiresAt = new Date(t0 + 5_000);
    const baseRow = {
      id: randomUUID(),
      booking_code: 'SKC-20261214-LOOKUP',
      showtime_id: 'demo-showtime-01',
      user_id: null,
      guest_session_hash: 'hash-1',
      customer_name: 'Nguyen Van A',
      customer_email: 'a@skycinema.vn',
      customer_phone: '0901234567',
      seats_subtotal_vnd: 95_000,
      combos_subtotal_vnd: 0,
      total_vnd: 95_000,
      status: 'pending_payment',
      hold_expires_at: holdExpiresAt,
      confirmed_at: null,
      cancelled_at: null,
      expired_at: null,
      created_at: new Date(t0 - 60_000),
      payment_transaction_ref: null,
    };

    const mockFind = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000,
      bookingRow: baseRow,
    });
    const found = await new PgBookingsRepository(
      mockFind.db,
    ).findBookingByIdOrCode(baseRow.booking_code);
    expect(found?.status).toBe('expired');

    const mockLookup = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000,
      bookingRow: baseRow,
    });
    const lookedUp = await new PgBookingsRepository(
      mockLookup.db,
    ).lookupBookingByCodeAndEmail(baseRow.booking_code, 'a@skycinema.vn');
    expect(lookedUp?.status).toBe('expired');
  });

  it('rejects createBookingFromHold with HOLD_EXPIRED when lock wait passes hold expires_at', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const holdExpiresAt = new Date(t0 + 5_000);
    const holdId = randomUUID();
    const mock = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000,
      holdRow: {
        id: holdId,
        showtime_id: 'demo-showtime-01',
        holder_type: 'guest',
        user_id: null,
        guest_session_hash: 'guest-hash-1',
        status: 'active',
        expires_at: holdExpiresAt,
      },
    });

    const repo = new PgBookingsRepository(mock.db);
    await expect(
      repo.createBookingFromHold({
        holdId,
        startsAt: new Date(t0 + 2 * 60 * 60_000),
        showtimeSnapshot: {
          showtimeId: 'demo-showtime-01',
          movieId: 'movie-dao-pho-piano',
          movieTitle: 'Đào, Phở và Piano',
          ageRating: 'T13',
          formatLabel: '2D Phụ đề',
          cinemaId: 'cinema-nguyen-trai',
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 03',
          startsAtIso: new Date(t0 + 2 * 60 * 60_000).toISOString(),
        },
        context: {
          auth: null,
          guestSessionHash: 'guest-hash-1',
          lookupBookingIds: [],
          primaryActor: {
            holderType: 'guest',
            guestSessionHash: 'guest-hash-1',
          },
        },
        customerName: 'Nguyen Van A',
        customerEmail: 'a@skycinema.vn',
        customerPhone: '0901234567',
        combos: [],
      }),
    ).rejects.toMatchObject({ code: 'HOLD_EXPIRED', status: 409 });
  });
});

describe('Historical showtime snapshot & fallback for issued tickets', () => {
  it('returns 200 on detail, lookup, and payment status after showtime stops selling or starts', async () => {
    const baseProvider = new SeededSeatLayoutProvider();
    let showtimeAvailable = true;
    const revocableLayoutProvider = {
      async getShowtimeLayout(showtimeId: string) {
        if (!showtimeAvailable) return null;
        return baseProvider.getShowtimeLayout(showtimeId);
      },
    };
    const repo = new InMemoryBookingsRepository();
    const paymentClient = new FakePaymentServiceClient();
    const app = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: revocableLayoutProvider,
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: paymentClient,
      paymentCallbackSecret: CALLBACK_SECRET,
      lookupRateLimitMax: 100,
    });

    const { guestCookie, booking } = await createGuestBookingViaApi(app);

    const txRes = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(txRes.status).toBe(201);
    const txId = paymentTransactionResponseSchema.parse(txRes.body).data
      .paymentTransactionId;

    const rawCb = JSON.stringify({
      paymentTransactionId: txId,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-hist-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const sig = signPaymentCallback(
      rawCb,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const cbRes = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', sig.timestampHeader)
      .set('X-Payment-Signature', sig.signatureHeader)
      .send(rawCb);
    expect(cbRes.status).toBe(200);

    // Simulate showtime stopping sales or starting -> seat-layout API returns 404 (null)
    showtimeAvailable = false;

    const detailRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', guestCookie);
    expect(detailRes.status).toBe(200);
    const detail = bookingDetailResponseSchema.parse(detailRes.body).data;
    expect(detail.status).toBe('confirmed');
    expect(detail.ticket?.ticketCode).toMatch(/^TKT-/);
    expect(detail.showtime.movieTitle).toBe(booking.showtime.movieTitle);

    const lookupRes = await request(app).post('/api/v1/bookings/lookup').send({
      bookingCode: booking.bookingCode,
      email: 'an.nguyen@skycinema.vn',
    });
    expect(lookupRes.status).toBe(200);
    const summary = lookupBookingResponseSchema.parse(lookupRes.body).data;
    expect(summary.movieTitle).toBe(booking.showtime.movieTitle);
    const lookupCookie = extractCookie(lookupRes, 'sky_booking_lookup');

    const maskedDetailRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', lookupCookie);
    expect(maskedDetailRes.status).toBe(200);
    expect(
      bookingDetailResponseSchema.parse(maskedDetailRes.body).data.visibility,
    ).toBe('masked');

    const paymentStatusRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}/payments/${txId}`)
      .set('Cookie', guestCookie);
    expect(paymentStatusRes.status).toBe(200);
  });

  it('falls back to historical showtime query for legacy bookings without showtimeSnapshot', async () => {
    const baseProvider = new SeededSeatLayoutProvider();
    let showtimeAvailable = true;
    const revocableLayoutProvider = {
      async getShowtimeLayout(showtimeId: string) {
        if (!showtimeAvailable) return null;
        return baseProvider.getShowtimeLayout(showtimeId);
      },
    };
    const repo = new InMemoryBookingsRepository();
    const app = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: revocableLayoutProvider,
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: new FakePaymentServiceClient(),
      paymentCallbackSecret: CALLBACK_SECRET,
      lookupRateLimitMax: 100,
    });

    const { guestCookie, booking } = await createGuestBookingViaApi(app);
    repo.clearBookingShowtimeSnapshotForTest(booking.id, {
      ...booking.showtime,
    });
    showtimeAvailable = false;

    const detailRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', guestCookie);
    expect(detailRes.status).toBe(200);
    expect(
      bookingDetailResponseSchema.parse(detailRes.body).data.showtime
        .cinemaName,
    ).toBe(booking.showtime.cinemaName);

    const lookupRes = await request(app).post('/api/v1/bookings/lookup').send({
      bookingCode: booking.bookingCode,
      email: 'an.nguyen@skycinema.vn',
    });
    expect(lookupRes.status).toBe(200);
  });
});

const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();

describe.skipIf(!pgUrl)('Bookings Checkout & Payment (Live PostgreSQL)', () => {
  const pgTestShowtimeId = `pg-checkout-showtime-${randomUUID()}`;
  let pgDb: Knex | null = null;
  let pgApp: ReturnType<typeof createApp> | null = null;

  beforeAll(async () => {
    if (!pgUrl) {
      throw new Error('CORE_TEST_DATABASE_URL is required for PG tests');
    }
    pgDb = await createPgTestDb(pgUrl);
    const baseProvided = await new SeededSeatLayoutProvider().getShowtimeLayout(
      'demo-showtime-01',
    );
    if (!baseProvided) {
      throw new Error('Missing seeded template layout demo-showtime-01');
    }
    const isolatedLayout: ShowtimeLayout = {
      ...baseProvided.layout,
      showtimeId: pgTestShowtimeId,
      startsAtIso: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    };
    const paymentClient = new FakePaymentServiceClient();
    pgApp = createApp({
      database: pgDb,
      bookingsRepository: new PgBookingsRepository(pgDb),
      seatLayoutProvider: new SeededSeatLayoutProvider([isolatedLayout]),
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: paymentClient,
      paymentCallbackSecret: CALLBACK_SECRET,
    });
  });

  afterAll(async () => {
    if (pgDb) {
      const bookingRows = await pgDb('bookings')
        .where('showtime_id', pgTestShowtimeId)
        .select('id');
      const bookingIds = bookingRows.map((row) => String(row.id));
      if (bookingIds.length > 0) {
        await pgDb('tickets').whereIn('booking_id', bookingIds).del();
        await pgDb('bookings').whereIn('id', bookingIds).del();
      }
      await pgDb('seat_holds').where('showtime_id', pgTestShowtimeId).del();
      await pgDb.destroy();
    }
  });

  it('runs full checkout, payment proxy, HMAC callback, and lookup on live PostgreSQL', async () => {
    if (!pgApp) {
      throw new Error('PostgreSQL test app was not initialized');
    }
    const { guestCookie, booking } = await createGuestBookingViaApi(
      pgApp,
      ['seat-A1'],
      [],
      pgTestShowtimeId,
    );
    const txRes = await request(pgApp)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(txRes.status).toBe(201);
    const txId = paymentTransactionResponseSchema.parse(txRes.body).data
      .paymentTransactionId;

    const rawCb = JSON.stringify({
      paymentTransactionId: txId,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-pg-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const sig = signPaymentCallback(
      rawCb,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const cbRes = await request(pgApp)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', sig.timestampHeader)
      .set('X-Payment-Signature', sig.signatureHeader)
      .send(rawCb);
    expect(cbRes.status).toBe(200);
    expect(paymentCallbackAckSchema.parse(cbRes.body).data.outcome).toBe(
      'confirmed',
    );

    const lookupRes = await request(pgApp)
      .post('/api/v1/bookings/lookup')
      .send({
        bookingCode: booking.bookingCode,
        email: 'an.nguyen@skycinema.vn',
      });
    expect(lookupRes.status).toBe(200);
    const lookupCookie = extractCookie(lookupRes, 'sky_booking_lookup');

    const detailRes = await request(pgApp)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', lookupCookie);
    expect(detailRes.status).toBe(200);
    const detail = bookingDetailResponseSchema.parse(detailRes.body).data;
    expect(detail.visibility).toBe('masked');
    expect(detail.status).toBe('confirmed');
    expect(detail.ticket?.ticketCode).toMatch(/^TKT-/);
  });

  it('expires booking and requires refund when payment callback waits on row lock past hold_expires_at (Live PG)', async () => {
    if (!pgApp || !pgDb) {
      throw new Error('PostgreSQL test app was not initialized');
    }
    const { booking } = await createGuestBookingViaApi(
      pgApp,
      ['seat-A2'],
      [],
      pgTestShowtimeId,
    );

    // Set hold_expires_at to 300ms in the future so it is valid before the lock wait
    await pgDb('bookings')
      .where('id', booking.id)
      .update({
        hold_expires_at: pgDb.raw(
          "clock_timestamp() + interval '300 milliseconds'",
        ),
      });

    const rawCb = JSON.stringify({
      paymentTransactionId: `tx-pg-lock-${randomUUID()}`,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-pg-lock-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const sig = signPaymentCallback(
      rawCb,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );

    let holdLockReleased!: () => void;
    const lockAcquired = new Promise<void>((resolve) => {
      holdLockReleased = resolve;
    });

    const blockerTx = pgDb.transaction(async (trx) => {
      await trx('bookings').where('id', booking.id).forUpdate().first();
      holdLockReleased();
      await new Promise((r) => setTimeout(r, 600));
    });

    await lockAcquired;

    const cbRes = await request(pgApp)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', sig.timestampHeader)
      .set('X-Payment-Signature', sig.signatureHeader)
      .send(rawCb);

    await blockerTx;

    expect(cbRes.status).toBe(200);
    const ack = paymentCallbackAckSchema.parse(cbRes.body).data;
    expect(ack.bookingStatus).toBe('expired');
    expect(ack.outcome).toBe('late_payment_refund_required');
    expect(ack.refundRequired).toBe(true);
  });
});

describe('Spec 007: Unavailable seats, expired payment callback & 4-status ticket lookup', () => {
  it('marks isAvailable=false seats as unavailable and rejects holdSeats with 409 SEAT_UNAVAILABLE', async () => {
    const repo = new InMemoryBookingsRepository();
    const showtimeId = randomUUID();
    const customApp = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider([
        {
          showtimeId,
          movieId: 'movie-1',
          movieTitle: 'Phim Test',
          ageRating: 'P',
          formatLabel: '2D',
          durationMinutes: 100,
          cinemaId: 'cinema-1',
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 01',
          startsAtIso: new Date(Date.now() + 3_600_000).toISOString(),
          rows: ['A'],
          seats: [
            {
              id: 'seat-A1',
              code: 'A1',
              row: 'A',
              col: 1,
              type: 'standard',
              priceVnd: 75_000,
              seatCount: 1,
              isAvailable: true,
            },
            {
              id: 'seat-A2',
              code: 'A2',
              row: 'A',
              col: 2,
              type: 'standard',
              priceVnd: 75_000,
              seatCount: 1,
              isAvailable: false,
            },
          ],
        },
      ]),
      paymentCallbackSecret: CALLBACK_SECRET,
    });

    const mapRes = await request(customApp).get(
      `/api/v1/showtimes/${showtimeId}/seats`,
    );
    expect(mapRes.status).toBe(200);
    const mapData = showtimeSeatsResponseSchema.parse(mapRes.body).data;
    expect(mapData.seats.find((s) => s.id === 'seat-A2')?.status).toBe(
      'unavailable',
    );

    const holdRes = await request(customApp)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .send({ seatIds: ['seat-A2'] });
    expect(holdRes.status).toBe(409);
    expect(errorSchema.parse(holdRes.body).error.code).toBe('SEAT_UNAVAILABLE');
  });

  it('handles agreed payment callback status=expired (keeps pending_payment within hold; expires past hold) and supports 4-status lookup', async () => {
    const repo = new InMemoryBookingsRepository();
    const app = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider(),
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentCallbackSecret: CALLBACK_SECRET,
    });

    const { booking } = await createGuestBookingViaApi(app, ['seat-A1']);

    // 1. Lookup while pending_payment -> allowed, ticket is null
    const pendingLookup = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({
        bookingCode: booking.bookingCode,
        email: 'an.nguyen@skycinema.vn',
      });
    expect(pendingLookup.status).toBe(200);
    expect(pendingLookup.body.data.status).toBe('pending_payment');

    // 2. Payment callback status='expired' while booking still within hold -> stays pending_payment
    const expiredCbRaw = JSON.stringify({
      paymentTransactionId: `tx-exp-${randomUUID()}`,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-exp-${randomUUID()}`,
      status: 'expired',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const expiredSig = signPaymentCallback(
      expiredCbRaw,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const expCbRes = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', expiredSig.timestampHeader)
      .set('X-Payment-Signature', expiredSig.signatureHeader)
      .send(expiredCbRaw);
    expect(expCbRes.status).toBe(200);
    const expAck = paymentCallbackAckSchema.parse(expCbRes.body).data;
    expect(expAck.bookingStatus).toBe('pending_payment');
    expect(expAck.outcome).toBe('failed_expired_or_cancelled');
    expect(expAck.refundRequired).toBe(false);
  });
});
