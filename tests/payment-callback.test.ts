import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  signPaymentCallback,
  verifyPaymentCallbackSignature,
} from '@skycinema/contracts/payment-signature';
import { sendPaymentCallback } from '../services/payment/src/modules/callbacks/sender';
import { createCallbackRouter } from '../services/payment/src/modules/callbacks/routes';
import {
  retryDelayMs,
  startCallbackWorker,
} from '../services/payment/src/modules/callbacks/worker';
const key = 'local-payment-callback-secret-change-me';
const id = '00000000-0000-4000-8000-000000000901';
const payload = {
  paymentTransactionId: '00000000-0000-4000-8000-000000000902',
  bookingRef: 'SKC-CALLBACK-001',
  paymentEventId: id,
  status: 'succeeded' as const,
  amountVnd: 305000,
  confirmedAtIso: '2026-12-07T10:00:00.000Z',
};
const rawBody = JSON.stringify(payload),
  timestampSec = 1807005600;
const ack = {
  data: {
    accepted: true,
    alreadyProcessed: false,
    bookingRef: payload.bookingRef,
    bookingStatus: 'confirmed' as const,
    outcome: 'confirmed' as const,
    refundRequired: false,
  },
};
const options = {
  rawBody,
  eventId: id,
  bookingRef: payload.bookingRef,
  requestId: id,
  url: 'http://localhost/api/v1/internal/bookings/payment-callback',
  secret: key,
  timestampSec,
  timeoutMs: 100,
};
describe('Callback HMAC', () => {
  it('signs raw UTF-8 body and verifies the exact bytes', () => {
    const raw = '{ "note": "Tiếng Việt", "x": 1 }';
    const signed = signPaymentCallback(raw, timestampSec, key);
    expect(
      verifyPaymentCallbackSignature({
        rawBody: raw,
        ...signed,
        secret: key,
        nowEpochSec: timestampSec,
      }).ok,
    ).toBe(true);
    expect(
      verifyPaymentCallbackSignature({
        rawBody: JSON.stringify(JSON.parse(raw)),
        ...signed,
        secret: key,
        nowEpochSec: timestampSec,
      }).ok,
    ).toBe(false);
  });
  it('rejects wrong secret, altered signature and missing headers', () => {
    const signed = signPaymentCallback(rawBody, timestampSec, key);
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        ...signed,
        secret: key + 'wrong',
        nowEpochSec: timestampSec,
      }).ok,
    ).toBe(false);
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        ...signed,
        signatureHeader: 'sha256=' + '0'.repeat(64),
        secret: key,
        nowEpochSec: timestampSec,
      }).ok,
    ).toBe(false);
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        secret: key,
        timestampHeader: undefined,
        signatureHeader: undefined,
      }).ok,
    ).toBe(false);
  });
  it('accepts exactly 300 seconds and rejects beyond the window in either direction', () => {
    for (const delta of [-300, 300]) {
      const signed = signPaymentCallback(rawBody, timestampSec + delta, key);
      expect(
        verifyPaymentCallbackSignature({
          rawBody,
          ...signed,
          secret: key,
          nowEpochSec: timestampSec,
        }).ok,
      ).toBe(true);
    }
    for (const delta of [-301, 301]) {
      const signed = signPaymentCallback(rawBody, timestampSec + delta, key);
      expect(
        verifyPaymentCallbackSignature({
          rawBody,
          ...signed,
          secret: key,
          nowEpochSec: timestampSec,
        }).ok,
      ).toBe(false);
    }
  });
  it('rejects invalid timestamps, secret and signature formats', () => {
    for (const timestampHeader of [
      'NaN',
      'Infinity',
      '-1',
      '1.5',
      '9007199254740992',
    ])
      expect(
        verifyPaymentCallbackSignature({
          rawBody,
          timestampHeader,
          signatureHeader: 'sha256=' + '0'.repeat(64),
          secret: key,
          nowEpochSec: timestampSec,
        }).ok,
      ).toBe(false);
    expect(() => signPaymentCallback(rawBody, NaN, key)).toThrow();
    expect(() => signPaymentCallback(rawBody, timestampSec, '')).toThrow();
  });
});
describe('Callback sender', () => {
  it('posts the exact raw body, headers and correlation ID without redirects', async () => {
    const fn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(ack)));
    const result = await sendPaymentCallback({ ...options, fetchImpl: fn });
    expect(result.kind).toBe('delivered');
    const [, init] = fn.mock.calls[0];
    expect(init?.body).toBe(rawBody);
    expect(init?.redirect).toBe('manual');
    const headers = new Headers(init?.headers);
    expect(headers.get('X-Request-Id')).toBe(id);
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        timestampHeader: headers.get('X-Payment-Timestamp')!,
        signatureHeader: headers.get('X-Payment-Signature')!,
        secret: key,
        nowEpochSec: timestampSec,
      }).ok,
    ).toBe(true);
  });
  it.each([408, 429, 500, 503])('retries transient HTTP %i', async (status) => {
    expect(
      (
        await sendPaymentCallback({
          ...options,
          fetchImpl: vi
            .fn<typeof fetch>()
            .mockResolvedValue(new Response('', { status })),
        })
      ).kind,
    ).toBe('retry');
  });
  it.each([301, 400, 401, 403, 404, 409, 422])(
    'does not retry permanent HTTP %i',
    async (status) => {
      expect(
        (
          await sendPaymentCallback({
            ...options,
            fetchImpl: vi
              .fn<typeof fetch>()
              .mockResolvedValue(new Response('', { status })),
          })
        ).kind,
      ).toBe('dead');
    },
  );
  it('retries network failure and aborts timed-out requests', async () => {
    expect(
      (
        await sendPaymentCallback({
          ...options,
          fetchImpl: vi
            .fn<typeof fetch>()
            .mockRejectedValue(Error('socket closed')),
        })
      ).errorCode,
    ).toBe('CALLBACK_NETWORK_ERROR');
    const fn: typeof fetch = async (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(Error('aborted')),
          { once: true },
        );
      });
    expect(
      (await sendPaymentCallback({ ...options, timeoutMs: 15, fetchImpl: fn }))
        .errorCode,
    ).toBe('CALLBACK_TIMEOUT');
  });
  it('rejects invalid, oversized or mismatched ACKs', async () => {
    const replies = [
      'not-json',
      JSON.stringify({
        ...ack,
        data: { ...ack.data, bookingRef: 'SKC-OTHER-001' },
      }),
      'x'.repeat(17000),
      JSON.stringify({ ...ack, data: { ...ack.data, accepted: false } }),
    ];
    for (const body of replies)
      expect(
        (
          await sendPaymentCallback({
            ...options,
            fetchImpl: vi
              .fn<typeof fetch>()
              .mockResolvedValue(new Response(body)),
          })
        ).kind,
      ).toBe('dead');
  });
  it('accepts refundRequired as information only', async () => {
    const response = {
      data: {
        ...ack.data,
        bookingStatus: 'expired',
        outcome: 'late_payment_refund_required',
        refundRequired: true,
      },
    };
    const result = await sendPaymentCallback({
      ...options,
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(JSON.stringify(response))),
    });
    expect(result.kind).toBe('delivered');
    expect(result.ack?.data.refundRequired).toBe(true);
  });
  it('rejects invalid event identity without sending', async () => {
    const fn = vi.fn<typeof fetch>();
    expect(
      (
        await sendPaymentCallback({
          ...options,
          eventId: 'wrong-event',
          fetchImpl: fn,
        })
      ).kind,
    ).toBe('dead');
    expect(fn).not.toHaveBeenCalled();
  });
  it('bounds retry schedule and stops the polling runner', async () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([
      10000, 30000, 120000, 300000,
    ]);
    const processNext = vi.fn(async () => false);
    const runner = startCallbackWorker({ processNext }, 100, () => {});
    await runner.stop();
    expect(processNext).toHaveBeenCalledTimes(1);
  });
});
describe('Callback ACK semantics', () => {
  it('rejects a late-payment ACK that incorrectly omits refund flag', async () => {
    const body = {
      data: {
        ...ack.data,
        bookingStatus: 'expired',
        outcome: 'late_payment_refund_required',
        refundRequired: false,
      },
    };
    expect(
      (
        await sendPaymentCallback({
          ...options,
          fetchImpl: vi
            .fn<typeof fetch>()
            .mockResolvedValue(new Response(JSON.stringify(body))),
        })
      ).errorCode,
    ).toBe('ACK_INCONSISTENT');
  });
  it('accepts a failed payment ACK without confirming or refunding', async () => {
    const failed = { ...payload, status: 'failed' };
    const body = {
      data: {
        ...ack.data,
        bookingStatus: 'expired',
        outcome: 'failed_expired_or_cancelled',
        refundRequired: false,
      },
    };
    expect(
      (
        await sendPaymentCallback({
          ...options,
          rawBody: JSON.stringify(failed),
          fetchImpl: vi
            .fn<typeof fetch>()
            .mockResolvedValue(new Response(JSON.stringify(body))),
        })
      ).kind,
    ).toBe('delivered');
  });
  it('rejects malformed event JSON without sending', async () => {
    const fn = vi.fn<typeof fetch>();
    expect(
      (await sendPaymentCallback({ ...options, rawBody: '{', fetchImpl: fn }))
        .errorCode,
    ).toBe('INVALID_EVENT_PAYLOAD');
    expect(fn).not.toHaveBeenCalled();
  });
});
describe('Internal callback endpoints', () => {
  const completion = {
    data: {
      paymentTransactionId: payload.paymentTransactionId,
      paymentEventId: id,
      status: 'succeeded' as const,
      deliveryStatus: 'pending',
      alreadyRecorded: false,
    },
  };
  function setup(enabled: boolean) {
    const service = {
      record: vi.fn(async () => completion),
      getEvent: vi.fn(async () => null),
    };
    const app = express();
    app.use(express.json());
    app.use(
      '/api/v1/payments',
      createCallbackRouter({
        secret: key,
        simulationEnabled: enabled,
        service,
      }),
    );
    return { app, service };
  }
  it('requires service token and opt-in simulation', async () => {
    const { app, service } = setup(false);
    expect(
      (
        await request(app)
          .post(
            '/api/v1/payments/transactions/' +
              payload.paymentTransactionId +
              '/simulate',
          )
          .send({ status: 'succeeded' })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post(
            '/api/v1/payments/transactions/' +
              payload.paymentTransactionId +
              '/simulate',
          )
          .set('X-Service-Secret', key)
          .send({ status: 'succeeded' })
      ).status,
    ).toBe(404);
    expect(service.record).not.toHaveBeenCalled();
  });
  it('records outcome and validates input', async () => {
    const { app, service } = setup(true);
    expect(
      (
        await request(app)
          .post(
            '/api/v1/payments/transactions/' +
              payload.paymentTransactionId +
              '/simulate',
          )
          .set('X-Service-Secret', key)
          .send({ status: 'succeeded' })
      ).status,
    ).toBe(201);
    expect(
      (
        await request(app)
          .post(
            '/api/v1/payments/transactions/' +
              payload.paymentTransactionId +
              '/simulate',
          )
          .set('X-Service-Secret', key)
          .send({ status: 'refunded' })
      ).status,
    ).toBe(400);
    expect(service.record).toHaveBeenCalledTimes(1);
  });
});

describe('Callback resilience: stale timestamp >300s & tampered signature (T077)', () => {
  it('rejects timestamps older than 300s and tampered signatures or bodies', () => {
    const staleTimestamp = String(timestampSec - 301);
    const validForStale = signPaymentCallback(
      rawBody,
      Number(staleTimestamp),
      key,
    ).signatureHeader;
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        timestampHeader: staleTimestamp,
        signatureHeader: validForStale,
        secret: key,
        nowEpochSec: timestampSec,
      }),
    ).toMatchObject({ ok: false });

    const validSig = signPaymentCallback(
      rawBody,
      timestampSec,
      key,
    ).signatureHeader;
    const tamperedBody = rawBody.replace('succeeded', 'failed');
    expect(
      verifyPaymentCallbackSignature({
        rawBody: tamperedBody,
        timestampHeader: String(timestampSec),
        signatureHeader: validSig,
        secret: key,
        nowEpochSec: timestampSec,
      }),
    ).toMatchObject({ ok: false });

    const tamperedSig =
      validSig.slice(0, -1) + (validSig.endsWith('a') ? 'b' : 'a');
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        timestampHeader: String(timestampSec),
        signatureHeader: tamperedSig,
        secret: key,
        nowEpochSec: timestampSec,
      }),
    ).toMatchObject({ ok: false });
  });
});
