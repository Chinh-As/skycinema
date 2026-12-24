import {
  refundCallbackAckSchema,
  refundCallbackPayloadSchema,
  type RefundCallbackAck,
} from '@skycinema/contracts';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';

export type RefundDeliveryResult = {
  kind: 'delivered' | 'retry' | 'dead';
  httpStatus: number | null;
  errorCode: string | null;
  ack: RefundCallbackAck | null;
};

export async function sendRefundCallback(options: {
  rawBody: string;
  eventId: string;
  bookingRef: string;
  requestId: string;
  url: string;
  secret: string;
  timestampSec: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}): Promise<RefundDeliveryResult> {
  const fail = (
    kind: 'retry' | 'dead',
    errorCode: string,
    httpStatus: number | null = null,
  ): RefundDeliveryResult => ({ kind, errorCode, httpStatus, ack: null });
  let body: unknown;
  try {
    body = JSON.parse(options.rawBody);
  } catch {
    return fail('dead', 'INVALID_REFUND_EVENT');
  }
  const parsed = refundCallbackPayloadSchema.safeParse(body);
  if (
    !parsed.success ||
    parsed.data.paymentEventId !== options.eventId ||
    parsed.data.bookingRef !== options.bookingRef
  )
    return fail('dead', 'INVALID_REFUND_EVENT');

  const signature = signPaymentCallback(
    options.rawBody,
    options.timestampSec,
    options.secret,
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  timer.unref();
  try {
    const response = await (options.fetchImpl ?? fetch)(options.url, {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Payment-Timestamp': signature.timestampHeader,
        'X-Payment-Signature': signature.signatureHeader,
        'X-Request-Id': options.requestId,
      },
      body: options.rawBody,
    });
    if (!response.ok) {
      await response.body?.cancel();
      return fail(
        response.status === 408 ||
          response.status === 429 ||
          response.status >= 500
          ? 'retry'
          : 'dead',
        response.status >= 500 ? 'HTTP_TRANSIENT' : 'HTTP_REJECTED',
        response.status,
      );
    }
    const rawAck = await response.json().catch(() => null);
    const ack = refundCallbackAckSchema.safeParse(rawAck);
    if (
      !ack.success ||
      ack.data.data.bookingRef !== options.bookingRef ||
      ack.data.data.refundId !== parsed.data.refundId
    ) {
      return fail('dead', 'INVALID_REFUND_ACK', response.status);
    }
    return {
      kind: 'delivered',
      httpStatus: response.status,
      errorCode: null,
      ack: ack.data,
    };
  } catch {
    return fail(
      'retry',
      controller.signal.aborted
        ? 'REFUND_CALLBACK_TIMEOUT'
        : 'REFUND_CALLBACK_NETWORK_ERROR',
    );
  } finally {
    clearTimeout(timer);
  }
}
