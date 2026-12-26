import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import express from 'express';
import knex from 'knex';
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
  userBookingListResponseSchema,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';
import { createApp } from '../services/core/src/app';
import type {
  AuthRepository,
  UserRecord,
} from '../services/core/src/modules/auth';
import { signAccessToken } from '../services/core/src/modules/auth/jwt';
import {
  KnexComboCatalogProvider,
  SeededComboCatalogProvider,
} from '../services/core/src/modules/bookings/combo-catalog-provider';
import { HttpPaymentServiceClient } from '../services/core/src/modules/bookings/payment-client';
import { listBookingsByUserId } from '../services/core/src/modules/bookings/bookings-checkout.repository';
import { SeededSeatLayoutProvider } from '../services/core/src/modules/bookings/seat-layout-provider';
import { sendPaymentCallback } from '../services/payment/src/modules/callbacks/sender';
import { createPaymentRouter } from '../services/payment/src/modules/transactions/routes';
import type { PaymentService } from '../services/payment/src/modules/transactions/service';
import {
  CALLBACK_SECRET,
  FakePaymentServiceClient,
  createGuestBookingViaApi,
  extractCookie,
} from './helpers/bookings-payment-test-helper';
import { InMemoryBookingsRepository } from './helpers/core-db-test-helper';

describe('Bookings Checkout, Payment Proxy, HMAC Callback & Lookup (US2-US4)', () => {
  let repo: InMemoryBookingsRepository;
  let paymentClient: FakePaymentServiceClient;
  let users: Map<string, UserRecord>;
  let authRepository: AuthRepository;
  let app: ReturnType<typeof createApp>;

  function registerTestUser(
    id: string,
    role: UserRecord['role'] = 'customer',
    overrides: Partial<UserRecord> = {},
  ) {
    const now = new Date();
    users.set(id, {
      id,
      email: `${id}@sky.test`,
      passwordHash: null,
      fullName: 'Test User',
      phone: null,
      role,
      status: 'active',
      cinemaIds: [],
      emailVerifiedAt: now,
      lockedAt: null,
      lockedReason: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
  }

  beforeEach(() => {
    repo = new InMemoryBookingsRepository();
    paymentClient = new FakePaymentServiceClient();
    users = new Map<string, UserRecord>();
    authRepository = {
      async findById(id: string) {
        const user = users.get(id);
        return user ? { ...user, cinemaIds: [...user.cinemaIds] } : null;
      },
    } as unknown as AuthRepository;
    app = createApp({
      authRepository,
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider(),
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: paymentClient,
      paymentCallbackSecret: CALLBACK_SECRET,
      lookupRateLimitMax: 5,
    });
  });

  // --- US2 ---
  it('US2: lists active combos from server catalog and rejects missing/invalid cinemaId', async () => {
    const missingRes = await request(app).get('/api/v1/bookings/combos');
    expect(missingRes.status).toBe(400);
    expect(errorSchema.parse(missingRes.body).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const res = await request(app).get(
      '/api/v1/bookings/combos?cinemaId=00000000-0000-4000-8000-0000000000c1',
    );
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
    registerTestUser(customerId, 'customer');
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

    const ownerRes = await request(app)
      .get(`/api/v1/bookings/${parsed.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(ownerRes.status).toBe(200);
    expect(
      bookingDetailResponseSchema.parse(ownerRes.body).data.visibility,
    ).toBe('full');

    const staleGuestRes = await request(app)
      .get(`/api/v1/bookings/${parsed.id}`)
      .set('Cookie', guestCookie);
    expect(staleGuestRes.status).toBe(403);
    expect(errorSchema.parse(staleGuestRes.body).error.code).toBe('FORBIDDEN');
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
      const readFlag = async () => {
        const response = await request(app)
          .get('/api/v1/bookings/' + booking.id)
          .set('Cookie', guestCookie)
          .expect(200);
        return bookingDetailResponseSchema.parse(response.body).data
          .canSimulatePayment;
      };
      env.PAYMENT_SIMULATION_ENABLED = 'false';
      expect(await readFlag()).toBe(false);
      await request(app)
        .post(url)
        .set('Cookie', guestCookie)
        .send(outcome)
        .expect(404);
      env.PAYMENT_SIMULATION_ENABLED = 'true';
      env.PAYMENT_CALLBACK_ENABLED = 'false';
      expect(await readFlag()).toBe(false);
      env.PAYMENT_CALLBACK_ENABLED = 'true';
      expect(await readFlag()).toBe(true);
      const adminId = randomUUID();
      registerTestUser(adminId, 'admin');
      const admin = await signAccessToken({
        userId: adminId,
        role: 'admin',
        cinemaIds: [],
      });
      const masked = await request(app)
        .get('/api/v1/bookings/' + booking.id)
        .set('Authorization', 'Bearer ' + admin.accessToken)
        .expect(200);
      expect(masked.body.data).toMatchObject({
        visibility: 'masked',
        canSimulatePayment: false,
      });
      await request(app).post(url).send(outcome).expect(401);
      const strangerId = randomUUID();
      registerTestUser(strangerId, 'customer');
      const stranger = await signAccessToken({
        userId: strangerId,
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

    const strangerId = randomUUID();
    registerTestUser(strangerId, 'customer');
    const { accessToken: strangerToken } = await signAccessToken({
      userId: strangerId,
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

  it('US3: returns existing succeeded payment transaction without creating a duplicate charge when callback is still in flight', async () => {
    const { guestCookie, booking } = await createGuestBookingViaApi(app, [
      'seat-B3',
    ]);

    const createTx1 = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(createTx1.status).toBe(201);
    const tx1 = paymentTransactionResponseSchema.parse(createTx1.body).data;
    expect(paymentClient.createdRequests).toHaveLength(1);

    // Payment marks transaction succeeded while callback to Core has not arrived yet
    paymentClient.transactions.get(tx1.paymentTransactionId)!.status =
      'succeeded';

    const replayTx = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(replayTx.status).toBe(200);
    const replayed = paymentTransactionResponseSchema.parse(replayTx.body).data;
    expect(replayed.paymentTransactionId).toBe(tx1.paymentTransactionId);
    expect(replayed.status).toBe('succeeded');
    expect(paymentClient.createdRequests).toHaveLength(1);
  });

  it('US3: assigns distinct idempotency keys across consecutive failed retries before callbacks arrive', async () => {
    const { guestCookie, booking } = await createGuestBookingViaApi(app, [
      'seat-B4',
    ]);

    const createTx1 = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(createTx1.status).toBe(201);
    const tx1 = paymentTransactionResponseSchema.parse(createTx1.body).data;
    expect(paymentClient.createdRequests[0]?.idempotencyKey).toBe(
      `tx-init:${booking.bookingCode}`,
    );

    // First failure without callback (failedEvents === 0)
    paymentClient.transactions.get(tx1.paymentTransactionId)!.status = 'failed';
    const retryTx2 = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(retryTx2.status).toBe(201);
    const tx2 = paymentTransactionResponseSchema.parse(retryTx2.body).data;
    expect(tx2.paymentTransactionId).not.toBe(tx1.paymentTransactionId);
    const key2 = paymentClient.createdRequests[1]?.idempotencyKey;
    expect(key2).toMatch(new RegExp(`^tx-init:${booking.bookingCode}:`));

    // Second failure without callback (failedEvents still === 0)
    paymentClient.transactions.get(tx2.paymentTransactionId)!.status = 'failed';
    const retryTx3 = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(retryTx3.status).toBe(201);
    const tx3 = paymentTransactionResponseSchema.parse(retryTx3.body).data;
    expect(tx3.paymentTransactionId).not.toBe(tx2.paymentTransactionId);
    const key3 = paymentClient.createdRequests[2]?.idempotencyKey;
    expect(key3).toMatch(new RegExp(`^tx-init:${booking.bookingCode}:`));
    expect(key3).not.toBe(key2);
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
    registerTestUser(customerId, 'customer');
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
    const otherId = randomUUID();
    registerTestUser(otherId, 'customer');
    const { accessToken: otherToken } = await signAccessToken({
      userId: otherId,
      role: 'customer',
      cinemaIds: [],
    });
    const otherView = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherView.status).toBe(403);

    // 4. Admin -> masked; Staff same cinema -> masked; Staff/Manager other cinema -> 403
    const adminId = randomUUID();
    registerTestUser(adminId, 'admin');
    const { accessToken: adminToken } = await signAccessToken({
      userId: adminId,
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
      authRepository,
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
    const staffSameId = randomUUID();
    registerTestUser(staffSameId, 'staff', { cinemaIds: [cinemaUuid] });
    const { accessToken: staffSameToken } = await signAccessToken({
      userId: staffSameId,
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

    const staffOtherId = randomUUID();
    const otherManagerCinemaId = randomUUID();
    registerTestUser(staffOtherId, 'manager', {
      cinemaIds: [otherManagerCinemaId],
    });
    const { accessToken: staffOtherCinema } = await signAccessToken({
      userId: staffOtherId,
      role: 'manager',
      cinemaIds: [otherManagerCinemaId],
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

  describe('Live user booking history (GET /api/v1/bookings)', () => {
    async function createAuthenticatedBooking(
      targetApp: ReturnType<typeof createApp>,
      accessToken: string,
      seatIds: string[],
    ) {
      const holdRes = await request(targetApp)
        .post('/api/v1/showtimes/demo-showtime-01/holds')
        .send({ seatIds });
      expect(holdRes.status).toBe(201);
      const guestCookie = extractCookie(holdRes, 'sky_guest_session');
      const holdData = createSeatHoldResponseSchema.parse(holdRes.body).data;
      const bookingRes = await request(targetApp)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', guestCookie)
        .send({
          holdId: holdData.holdId,
          customerName: 'Thành Viên',
          customerEmail: 'member@skycinema.vn',
          customerPhone: '0912345678',
          combos: [],
        });
      expect(bookingRes.status).toBe(201);
      return bookingDetailResponseSchema.parse(bookingRes.body).data;
    }

    function confirmBooking(
      targetRepo: InMemoryBookingsRepository,
      booking: {
        bookingCode: string;
        totalVnd: number;
      },
    ) {
      return targetRepo.handlePaymentCallbackAtomic({
        paymentTransactionId: `tx-history-${randomUUID()}`,
        bookingRef: booking.bookingCode,
        paymentEventId: `evt-history-${randomUUID()}`,
        status: 'succeeded',
        amountVnd: booking.totalVnd,
        confirmedAtIso: new Date().toISOString(),
      });
    }

    it('returns 401 UNAUTHORIZED when unauthenticated', async () => {
      const res = await request(app).get('/api/v1/bookings');
      expect(res.status).toBe(401);
      expect(errorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    });

    it('isolates user bookings, classifies tabs, counts, paginates and sorts newest first', async () => {
      let tick = Date.now();
      const localRepo = new InMemoryBookingsRepository({
        nowProvider: () => new Date(tick),
      });
      const localApp = createApp({
        authRepository,
        bookingsRepository: localRepo,
        seatLayoutProvider: new SeededSeatLayoutProvider(),
        comboCatalogProvider: new SeededComboCatalogProvider(),
        paymentServiceClient: new FakePaymentServiceClient(),
        paymentCallbackSecret: CALLBACK_SECRET,
      });
      const userId = randomUUID();
      const otherUserId = randomUUID();
      registerTestUser(userId, 'customer');
      registerTestUser(otherUserId, 'customer');
      const { accessToken } = await signAccessToken({
        userId,
        role: 'customer',
        cinemaIds: [],
      });
      const { accessToken: otherToken } = await signAccessToken({
        userId: otherUserId,
        role: 'customer',
        cinemaIds: [],
      });

      tick += 1000;
      const pendingBooking = await createAuthenticatedBooking(
        localApp,
        accessToken,
        ['seat-A1'],
      );
      tick += 1000;
      const confirmedBooking = await createAuthenticatedBooking(
        localApp,
        accessToken,
        ['seat-A2'],
      );
      expect(
        (await confirmBooking(localRepo, confirmedBooking)).bookingStatus,
      ).toBe('confirmed');
      tick += 1000;
      const cancelledBooking = await createAuthenticatedBooking(
        localApp,
        accessToken,
        ['seat-A3'],
      );
      localRepo.cancelBookingForTest(cancelledBooking.id);
      tick += 1000;
      await createAuthenticatedBooking(localApp, otherToken, ['seat-A4']);
      const { booking: guestBooking } = await createGuestBookingViaApi(
        localApp,
        ['seat-A5'],
      );

      const allRes = await request(localApp)
        .get('/api/v1/bookings?tab=all')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(allRes.status).toBe(200);
      const all = userBookingListResponseSchema.parse(allRes.body).data;
      expect(all.bookings.map((b) => b.bookingCode)).toEqual([
        cancelledBooking.bookingCode,
        confirmedBooking.bookingCode,
        pendingBooking.bookingCode,
      ]);
      expect(all.bookings).not.toContainEqual(
        expect.objectContaining({ bookingCode: guestBooking.bookingCode }),
      );
      expect(all.counts).toEqual({ upcoming: 2, history: 1 });
      expect(all.pagination).toEqual({
        page: 1,
        pageSize: 20,
        total: 3,
        totalPages: 1,
      });
      expect(all.bookings[2]?.holdExpiresAtIso).not.toBeNull();
      expect(all.bookings[0]?.holdExpiresAtIso).toBeNull();

      const upcomingRes = await request(localApp)
        .get('/api/v1/bookings?tab=upcoming&page=1&pageSize=1')
        .set('Authorization', `Bearer ${accessToken}`);
      const upcomingPage1 = userBookingListResponseSchema.parse(
        upcomingRes.body,
      ).data;
      expect(upcomingPage1.bookings.map((b) => b.bookingCode)).toEqual([
        confirmedBooking.bookingCode,
      ]);
      expect(upcomingPage1.pagination).toEqual({
        page: 1,
        pageSize: 1,
        total: 2,
        totalPages: 2,
      });

      const upcomingPage2Res = await request(localApp)
        .get('/api/v1/bookings?tab=upcoming&page=2&pageSize=1')
        .set('Authorization', `Bearer ${accessToken}`);
      const upcomingPage2 = userBookingListResponseSchema.parse(
        upcomingPage2Res.body,
      ).data;
      expect(upcomingPage2.bookings.map((b) => b.bookingCode)).toEqual([
        pendingBooking.bookingCode,
      ]);

      const historyRes = await request(localApp)
        .get('/api/v1/bookings?tab=history')
        .set('Authorization', `Bearer ${accessToken}`);
      const history = userBookingListResponseSchema.parse(historyRes.body).data;
      expect(history.bookings.map((b) => b.bookingCode)).toEqual([
        cancelledBooking.bookingCode,
      ]);
      expect(history.counts).toEqual({ upcoming: 2, history: 1 });
    });

    it('lazy-expires stale pending bookings on read and moves them into history', async () => {
      const userId = randomUUID();
      registerTestUser(userId, 'customer');
      const { accessToken } = await signAccessToken({
        userId,
        role: 'customer',
        cinemaIds: [],
      });
      const pending = await createAuthenticatedBooking(app, accessToken, [
        'seat-B1',
      ]);
      repo.backdateBookingHoldExpiryForTest(pending.id);

      const res = await request(app)
        .get('/api/v1/bookings')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(200);
      const data = userBookingListResponseSchema.parse(res.body).data;
      expect(data.counts).toEqual({ upcoming: 0, history: 1 });
      expect(data.bookings[0]?.bookingId).toBe(pending.id);
      expect(data.bookings[0]?.status).toBe('expired');
      expect(data.bookings[0]?.holdExpiresAtIso).toBeNull();
      const stored = await repo.findBookingByIdOrCode(pending.id);
      expect(stored?.status).toBe('expired');
    });

    it('returns 400 VALIDATION_ERROR for invalid query parameters', async () => {
      const userId = randomUUID();
      registerTestUser(userId, 'customer');
      const { accessToken } = await signAccessToken({
        userId,
        role: 'customer',
        cinemaIds: [],
      });
      for (const qs of ['tab=bogus', 'pageSize=999', 'page=0', 'extra=1']) {
        const res = await request(app)
          .get(`/api/v1/bookings?${qs}`)
          .set('Authorization', `Bearer ${accessToken}`);
        expect(res.status).toBe(400);
        expect(errorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('blocks locked customer JWTs on GET /api/v1/bookings and optionalAuth routes while letting anonymous guests pass', async () => {
      const { guestCookie, booking } = await createGuestBookingViaApi(app, [
        'seat-C2',
      ]);
      const lockedUserId = randomUUID();
      registerTestUser(lockedUserId, 'customer', {
        status: 'locked',
        lockedAt: new Date(),
        lockedReason: 'Account locked',
      });
      const { accessToken: lockedToken } = await signAccessToken({
        userId: lockedUserId,
        role: 'customer',
        cinemaIds: [],
      });

      for (const attempt of [
        request(app)
          .get('/api/v1/bookings')
          .set('Authorization', `Bearer ${lockedToken}`),
        request(app)
          .post('/api/v1/showtimes/demo-showtime-01/holds')
          .set('Authorization', `Bearer ${lockedToken}`)
          .send({ seatIds: ['seat-C3'] }),
        request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${lockedToken}`)
          .send({
            holdId: randomUUID(),
            customerName: 'Locked User',
            customerEmail: 'locked@skycinema.vn',
            customerPhone: '0912345678',
            combos: [],
          }),
        request(app)
          .get(`/api/v1/bookings/${booking.id}`)
          .set('Authorization', `Bearer ${lockedToken}`),
      ]) {
        const res = await attempt;
        expect(res.status).toBe(403);
        expect(errorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
      }

      const guestDetail = await request(app)
        .get(`/api/v1/bookings/${booking.id}`)
        .set('Cookie', guestCookie);
      expect(guestDetail.status).toBe(200);
    });

    it('listBookingsByUserId does not select b.refund_amount_vnd and derives refundAmountVnd from total_vnd', async () => {
      let selectedCols: unknown[] = [];
      const bookingRows = [
        {
          id: randomUUID(),
          booking_code: 'SKC-20261224-UNIT0001',
          showtime_id: 'demo-showtime-01',
          showtime_snapshot: null,
          status: 'confirmed',
          total_vnd: 100_000,
          hold_expires_at: new Date('2026-12-24T01:00:00Z'),
          created_at: new Date('2026-12-24T00:00:00Z'),
          refund_status: 'none',
          joined_showtime_id: null,
        },
        {
          id: randomUUID(),
          booking_code: 'SKC-20261224-UNIT0002',
          showtime_id: 'demo-showtime-01',
          showtime_snapshot: null,
          status: 'cancelled',
          total_vnd: 150_000,
          hold_expires_at: new Date('2026-12-24T01:00:00Z'),
          created_at: new Date('2026-12-24T00:00:00Z'),
          refund_status: 'refunded',
          joined_showtime_id: null,
        },
      ];
      const trx = Object.assign(
        vi.fn((table: string) => {
          if (table === 'bookings') {
            return {
              where: vi.fn().mockReturnThis(),
              andWhere: vi.fn().mockReturnThis(),
              forUpdate: vi.fn().mockReturnThis(),
              skipLocked: vi.fn().mockReturnThis(),
              select: vi.fn().mockResolvedValue([]),
            };
          }
          if (table === 'bookings as b') {
            return {
              joinRaw: vi.fn().mockReturnThis(),
              leftJoin: vi.fn().mockReturnThis(),
              where: vi.fn().mockReturnThis(),
              orderBy: vi.fn().mockReturnThis(),
              limit: vi.fn().mockReturnThis(),
              select: vi.fn(async (...cols: unknown[]) => {
                selectedCols = cols;
                return bookingRows;
              }),
            };
          }
          if (table === 'booking_seats') {
            return {
              whereIn: vi.fn().mockReturnThis(),
              orderBy: vi.fn().mockReturnThis(),
              select: vi.fn().mockResolvedValue([]),
            };
          }
          throw new Error(`Unexpected table ${table}`);
        }),
        {
          raw: vi.fn().mockResolvedValue({
            rows: [{ server_now: new Date('2026-12-24T00:00:00Z') }],
          }),
        },
      );
      const fakeDb = {
        transaction: vi.fn(async (cb: (t: unknown) => Promise<unknown>) =>
          cb(trx),
        ),
      } as unknown as knex.Knex;

      const result = await listBookingsByUserId(fakeDb, randomUUID());
      expect(selectedCols).not.toContain('b.refund_amount_vnd');
      expect(result.bookings.map((b) => b.refundAmountVnd)).toEqual([
        0, 150_000,
      ]);
    });
  });
});

const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();
const requirePg = process.env.REQUIRE_PG_TESTS === '1';

describe.skipIf(!pgUrl && !requirePg)(
  'Cinema-scoped combos (PostgreSQL, T015)',
  () => {
    const db = knex({
      client: 'pg',
      connection: pgUrl,
    });
    const cinemaA = randomUUID();
    const cinemaB = randomUUID();
    const cinemaEmpty = randomUUID();
    const comboAActive = randomUUID();
    const comboAInactive = randomUUID();
    const comboBActive = randomUUID();

    beforeAll(async () => {
      if (!pgUrl) {
        throw new Error('CORE_TEST_DATABASE_URL is required for T015 PG tests');
      }
      await db.migrate.latest({
        directory: 'services/core/migrations',
      });
      await db('cinemas').insert([
        {
          id: cinemaA,
          code: `CA-${cinemaA.slice(0, 6).toUpperCase()}`,
          name: 'Rạp A',
          address: 'Địa chỉ A',
          is_active: true,
        },
        {
          id: cinemaB,
          code: `CB-${cinemaB.slice(0, 6).toUpperCase()}`,
          name: 'Rạp B',
          address: 'Địa chỉ B',
          is_active: true,
        },
        {
          id: cinemaEmpty,
          code: `CE-${cinemaEmpty.slice(0, 6).toUpperCase()}`,
          name: 'Rạp Trống',
          address: 'Địa chỉ E',
          is_active: true,
        },
      ]);
      await db('combos').insert([
        {
          id: comboAActive,
          cinema_id: cinemaA,
          code: 'COMBO-A1',
          name: 'Combo A Active',
          description: 'Active combo for cinema A',
          price_vnd: 89_000,
          is_active: true,
        },
        {
          id: comboAInactive,
          cinema_id: cinemaA,
          code: 'COMBO-A2',
          name: 'Combo A Inactive',
          description: 'Inactive combo for cinema A',
          price_vnd: 59_000,
          is_active: false,
        },
        {
          id: comboBActive,
          cinema_id: cinemaB,
          code: 'COMBO-B1',
          name: 'Combo B Active',
          description: 'Active combo for cinema B',
          price_vnd: 99_000,
          is_active: true,
        },
      ]);
    });

    afterAll(async () => {
      await db('combos')
        .whereIn('cinema_id', [cinemaA, cinemaB, cinemaEmpty])
        .del();
      await db('cinemas').whereIn('id', [cinemaA, cinemaB, cinemaEmpty]).del();
      await db.destroy();
    });

    it('lists only active combos belonging to the requested cinema and never falls back for empty cinema', async () => {
      const app = createApp({
        database: db,
        comboCatalogProvider: new KnexComboCatalogProvider(db),
      });

      const resA = await request(app).get(
        `/api/v1/bookings/combos?cinemaId=${cinemaA}`,
      );
      expect(resA.status).toBe(200);
      const parsedA = bookingCombosResponseSchema.parse(resA.body);
      expect(parsedA.data.combos.map((c) => c.id)).toEqual([comboAActive]);

      const resEmpty = await request(app).get(
        `/api/v1/bookings/combos?cinemaId=${cinemaEmpty}`,
      );
      expect(resEmpty.status).toBe(200);
      expect(
        bookingCombosResponseSchema.parse(resEmpty.body).data.combos,
      ).toEqual([]);

      const resMissing = await request(app).get('/api/v1/bookings/combos');
      expect(resMissing.status).toBe(400);
    });

    it('rejects cross-cinema and inactive combos during booking creation', async () => {
      const layoutProvider = {
        async getShowtimeLayout(showtimeId: string) {
          return {
            source: 'seeded_fallback' as const,
            layout: {
              showtimeId,
              movieId: randomUUID(),
              movieTitle: 'Phim Test',
              ageRating: 'P' as const,
              formatLabel: '2D',
              durationMinutes: 100,
              cinemaId: cinemaA,
              cinemaName: 'Rạp A',
              roomName: 'Phòng 01',
              startsAtIso: new Date(Date.now() + 3_600_000).toISOString(),
              onlineBookingClosed: false,
              rows: ['A'],
              seats: [
                {
                  id: 'seat-A1',
                  code: 'A1',
                  row: 'A',
                  col: 1,
                  type: 'standard' as const,
                  priceVnd: 75_000,
                  seatCount: 1 as const,
                  isAvailable: true,
                },
              ],
            },
          };
        },
      };
      const repo = new InMemoryBookingsRepository();
      const app = createApp({
        database: db,
        bookingsRepository: repo,
        seatLayoutProvider: layoutProvider,
        comboCatalogProvider: new KnexComboCatalogProvider(db),
      });

      const holdRes = await request(app)
        .post('/api/v1/showtimes/st-combo-a/holds')
        .send({ seatIds: ['seat-A1'] });
      expect(holdRes.status).toBe(201);
      const guestCookie = extractCookie(holdRes, 'sky_guest_session');
      const holdId = createSeatHoldResponseSchema.parse(holdRes.body).data
        .holdId;

      for (const badComboId of [comboBActive, comboAInactive]) {
        const bookingRes = await request(app)
          .post('/api/v1/bookings')
          .set('Cookie', guestCookie)
          .send({
            holdId,
            customerName: 'Test User',
            customerEmail: 'test@skycinema.vn',
            customerPhone: '0901234567',
            combos: [{ comboId: badComboId, quantity: 1 }],
          });
        expect(bookingRes.status).toBe(400);
      }
    });

    it('enforces refund RBAC (Admin/Manager allowed, Staff denied) and idempotency (T034)', async () => {
      const repo = new InMemoryBookingsRepository();
      const fakePayment = new FakePaymentServiceClient();
      const staffUserId = randomUUID();
      const otherManagerUserId = randomUUID();
      const adminUserId = randomUUID();
      const lockedAdminUserId = randomUUID();
      const demotedManagerUserId = randomUUID();
      const otherManagerCinema = randomUUID();
      const now = new Date();
      const makeUser = (
        id: string,
        role: UserRecord['role'],
        overrides: Partial<UserRecord> = {},
      ): UserRecord => ({
        id,
        email: `${id}@sky.test`,
        passwordHash: null,
        fullName: 'Test User',
        phone: null,
        role,
        status: 'active',
        cinemaIds: [],
        emailVerifiedAt: now,
        lockedAt: null,
        lockedReason: null,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
      });
      const users = new Map<string, UserRecord>(
        [
          makeUser(staffUserId, 'staff', { cinemaIds: [cinemaA] }),
          makeUser(otherManagerUserId, 'manager', {
            cinemaIds: [otherManagerCinema],
          }),
          makeUser(adminUserId, 'admin'),
          makeUser(lockedAdminUserId, 'admin', {
            status: 'locked',
            lockedAt: now,
            lockedReason: 'Locked for test',
          }),
          makeUser(demotedManagerUserId, 'staff', { cinemaIds: [cinemaA] }),
        ].map((user) => [user.id, user]),
      );
      const authRepository = {
        async findById(id: string) {
          const user = users.get(id);
          return user ? { ...user, cinemaIds: [...user.cinemaIds] } : null;
        },
      } as unknown as AuthRepository;

      const rbacApp = createApp({
        bookingsRepository: repo,
        seatLayoutProvider: new SeededSeatLayoutProvider(),
        comboCatalogProvider: new SeededComboCatalogProvider(),
        paymentServiceClient: fakePayment,
        paymentCallbackSecret: CALLBACK_SECRET,
        authRepository,
      });

      const { guestCookie, booking } = await createGuestBookingViaApi(rbacApp, [
        'seat-A4',
      ]);
      const txRes = await request(rbacApp)
        .post(`/api/v1/bookings/${booking.id}/payments`)
        .set('Cookie', guestCookie);
      expect(txRes.status).toBe(201);

      const staffToken = (
        await signAccessToken({
          userId: staffUserId,
          role: 'staff',
          cinemaIds: [cinemaA],
        })
      ).accessToken;
      const otherManagerToken = (
        await signAccessToken({
          userId: otherManagerUserId,
          role: 'manager',
          cinemaIds: [otherManagerCinema],
        })
      ).accessToken;
      const adminToken = (
        await signAccessToken({
          userId: adminUserId,
          role: 'admin',
          cinemaIds: [],
        })
      ).accessToken;

      const unpaidRefundRes = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'booking_expired' });
      expect(unpaidRefundRes.status).toBe(409);
      expect(errorSchema.parse(unpaidRefundRes.body).error.code).toBe(
        'REFUND_NOT_ALLOWED',
      );

      const payPayload = JSON.stringify({
        paymentTransactionId: txRes.body.data.paymentTransactionId,
        bookingRef: booking.bookingCode,
        paymentEventId: `evt-t034-${randomUUID()}`,
        status: 'succeeded',
        amountVnd: booking.totalVnd,
        confirmedAtIso: new Date().toISOString(),
      });
      const paySig = signPaymentCallback(
        payPayload,
        Math.floor(Date.now() / 1000),
        CALLBACK_SECRET,
      );
      const payCb = await request(rbacApp)
        .post('/api/v1/internal/bookings/payment-callback')
        .set('Content-Type', 'application/json')
        .set('X-Payment-Timestamp', paySig.timestampHeader)
        .set('X-Payment-Signature', paySig.signatureHeader)
        .send(payPayload);
      expect(payCb.status).toBe(200);
      expect(
        paymentCallbackAckSchema.parse(payCb.body).data.bookingStatus,
      ).toBe('confirmed');

      const lockedAdminToken = (
        await signAccessToken({
          userId: lockedAdminUserId,
          role: 'admin',
          cinemaIds: [],
        })
      ).accessToken;
      const demotedManagerToken = (
        await signAccessToken({
          userId: demotedManagerUserId,
          role: 'manager',
          cinemaIds: [cinemaA],
        })
      ).accessToken;

      const staffRes = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/refund`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ reason: 'booking_expired' });
      expect(staffRes.status).toBe(403);

      const otherMgrRes = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/refund`)
        .set('Authorization', `Bearer ${otherManagerToken}`)
        .send({ reason: 'booking_expired' });
      expect(otherMgrRes.status).toBe(403);

      const adminRes1 = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'booking_expired' });
      expect(adminRes1.status).toBe(200);
      const afterRefund = await repo.findBookingByIdOrCode(booking.id);
      expect(afterRefund?.refundStatus).toBe('refunded');
      const adminRes2 = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'booking_expired' });
      expect(adminRes2.status).toBe(200);
      expect(adminRes2.body.data.refundId).toBe(adminRes1.body.data.refundId);

      const lockedRefund = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/refund`)
        .set('Authorization', `Bearer ${lockedAdminToken}`)
        .send({ reason: 'booking_expired' });
      expect(lockedRefund.status).toBe(403);
      expect(errorSchema.parse(lockedRefund.body).error.code).toBe('FORBIDDEN');

      const demotedRefund = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/refund`)
        .set('Authorization', `Bearer ${demotedManagerToken}`)
        .send({ reason: 'booking_expired' });
      expect(demotedRefund.status).toBe(403);
      expect(errorSchema.parse(demotedRefund.body).error.code).toBe(
        'FORBIDDEN',
      );

      const lockedShowtimes = await request(rbacApp)
        .get('/api/v1/staff/showtimes')
        .set('Authorization', `Bearer ${lockedAdminToken}`);
      expect(lockedShowtimes.status).toBe(403);
      expect(errorSchema.parse(lockedShowtimes.body).error.code).toBe(
        'FORBIDDEN',
      );

      const demotedCancel = await request(rbacApp)
        .post(`/api/v1/admin/bookings/${booking.id}/cancel`)
        .set('Authorization', `Bearer ${demotedManagerToken}`);
      expect(demotedCancel.status).toBe(403);
      expect(errorSchema.parse(demotedCancel.body).error.code).toBe(
        'FORBIDDEN',
      );
    });
  },
);
