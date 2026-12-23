import { describe, expect, it, vi } from 'vitest';
import { verifyPaymentCallbackSignature } from '@skycinema/contracts/payment-signature';
import { sendRefundCallback } from '../services/payment/src/modules/callbacks/refund-sender';

const secret = 'test_refund_callback_secret_with_32_bytes';
const payload = {
  paymentTransactionId: '00000000-0000-4000-8000-000000000001',
  refundId: '00000000-0000-4000-8000-000000000002',
  bookingRef: 'SKY-BOOKING-01',
  paymentEventId: '00000000-0000-4000-8000-000000000003',
  eventType: 'payment.refunded',
  status: 'succeeded',
  amountVnd: 150000,
  reason: 'booking_cancelled',
  confirmedAtIso: '2026-12-22T00:00:00.000Z',
};

describe('Payment refund callback sender', () => {
  it('signs and validates a matching Core ACK', async () => {
    const rawBody = JSON.stringify(payload);
    const fetchImpl = vi.fn(
      async (_url: RequestInfo | URL, init?: RequestInit) => {
        const signatureOk = verifyPaymentCallbackSignature({
          rawBody: String(init?.body),
          timestampHeader:
            new Headers(init?.headers).get('X-Payment-Timestamp') ?? undefined,
          signatureHeader:
            new Headers(init?.headers).get('X-Payment-Signature') ?? undefined,
          secret,
          nowEpochSec: 1797897600,
        });
        expect(signatureOk.ok).toBe(true);
        return new Response(
          JSON.stringify({
            data: {
              accepted: true,
              alreadyProcessed: false,
              bookingRef: payload.bookingRef,
              refundId: payload.refundId,
              refundStatus: 'refunded',
            },
          }),
          { status: 200 },
        );
      },
    );

    const result = await sendRefundCallback({
      rawBody,
      eventId: payload.paymentEventId,
      bookingRef: payload.bookingRef,
      requestId: 'request-1',
      url: 'http://core.test/api/v1/internal/bookings/refund-callback',
      secret,
      timestampSec: 1797897600,
      timeoutMs: 1000,
      fetchImpl,
    });
    expect(result.kind).toBe('delivered');
    expect(result.ack?.data.refundStatus).toBe('refunded');
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('rejects an event whose identifier does not match before sending', async () => {
    const fetchImpl = vi.fn();
    const result = await sendRefundCallback({
      rawBody: JSON.stringify(payload),
      eventId: '00000000-0000-4000-8000-000000000099',
      bookingRef: payload.bookingRef,
      requestId: 'request-1',
      url: 'http://core.test/api/v1/internal/bookings/refund-callback',
      secret,
      timestampSec: 1797897600,
      timeoutMs: 1000,
      fetchImpl,
    });
    expect(result).toMatchObject({
      kind: 'dead',
      errorCode: 'INVALID_REFUND_EVENT',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('retries transient Core failures', async () => {
    const fetchImpl = vi.fn(async () => new Response('busy', { status: 503 }));
    const result = await sendRefundCallback({
      rawBody: JSON.stringify(payload),
      eventId: payload.paymentEventId,
      bookingRef: payload.bookingRef,
      requestId: 'request-1',
      url: 'http://core.test/api/v1/internal/bookings/refund-callback',
      secret,
      timestampSec: 1797897600,
      timeoutMs: 1000,
      fetchImpl,
    });
    expect(result).toMatchObject({
      kind: 'retry',
      errorCode: 'HTTP_TRANSIENT',
    });
  });

  it('delivers booking_expired refund callbacks without rejecting as INVALID_REFUND_EVENT', async () => {
    const expiredPayload = { ...payload, reason: 'booking_expired' as const };
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              accepted: true,
              alreadyProcessed: false,
              bookingRef: expiredPayload.bookingRef,
              refundId: expiredPayload.refundId,
              refundStatus: 'refunded',
            },
          }),
          { status: 200 },
        ),
    );
    const result = await sendRefundCallback({
      rawBody: JSON.stringify(expiredPayload),
      eventId: expiredPayload.paymentEventId,
      bookingRef: expiredPayload.bookingRef,
      requestId: 'request-2',
      url: 'http://core.test/api/v1/internal/bookings/refund-callback',
      secret,
      timestampSec: 1797897600,
      timeoutMs: 1000,
      fetchImpl,
    });
    expect(result.kind).toBe('delivered');
    expect(result.ack?.data.refundStatus).toBe('refunded');
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
