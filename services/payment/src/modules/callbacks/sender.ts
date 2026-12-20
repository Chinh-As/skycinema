import {
  paymentCallbackPayloadSchema,
  paymentCallbackAckSchema,
  type PaymentCallbackAck,
} from '@skycinema/contracts';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';
export type DeliveryResult = {
  kind: 'delivered' | 'retry' | 'dead';
  httpStatus: number | null;
  errorCode: string | null;
  ack: PaymentCallbackAck | null;
};
export async function sendPaymentCallback(options: {
  rawBody: string;
  eventId: string;
  bookingRef: string;
  requestId: string;
  url: string;
  secret: string;
  timestampSec: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}): Promise<DeliveryResult> {
  const fail = (
    kind: 'retry' | 'dead',
    errorCode: string,
    httpStatus: number | null = null,
  ): DeliveryResult => ({ kind, errorCode, httpStatus, ack: null });
  let input: unknown;
  try {
    input = JSON.parse(options.rawBody);
  } catch {
    return fail('dead', 'INVALID_EVENT_PAYLOAD');
  }
  const parsed = paymentCallbackPayloadSchema.safeParse(input);
  if (
    !parsed.success ||
    parsed.data.paymentEventId !== options.eventId ||
    parsed.data.bookingRef !== options.bookingRef
  )
    return fail('dead', 'INVALID_EVENT_PAYLOAD');
  const headers = signPaymentCallback(
      options.rawBody,
      options.timestampSec,
      options.secret,
    ),
    controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  timer.unref();
  try {
    const response = await (options.fetchImpl ?? fetch)(options.url, {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Payment-Timestamp': headers.timestampHeader,
        'X-Payment-Signature': headers.signatureHeader,
        'X-Request-Id': options.requestId,
      },
      body: options.rawBody,
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500
      )
        return fail('retry', 'HTTP_TRANSIENT', response.status);
      return fail('dead', 'HTTP_REJECTED', response.status);
    }
    // Bound ACK bytes and total request time, including reading the response body.
    const reader = response.body?.getReader();
    if (!reader) return fail('dead', 'INVALID_ACK', response.status);
    const decoder = new TextDecoder();
    let bytes = 0,
      text = '';
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 16384) {
        await reader.cancel();
        return fail('dead', 'ACK_TOO_LARGE', response.status);
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return fail('dead', 'INVALID_ACK', response.status);
    }
    const ack = paymentCallbackAckSchema.safeParse(json);
    if (!ack.success) return fail('dead', 'INVALID_ACK', response.status);
    if (!ack.data.data.accepted)
      return fail('dead', 'ACK_NOT_ACCEPTED', response.status);
    if (ack.data.data.bookingRef !== options.bookingRef)
      return fail('dead', 'ACK_BOOKING_MISMATCH', response.status);
    if (
      (parsed.data.status !== 'succeeded' && ack.data.data.refundRequired) ||
      (ack.data.data.outcome === 'confirmed' &&
        (ack.data.data.refundRequired ||
          ack.data.data.bookingStatus !== 'confirmed'))
    )
      return fail('dead', 'ACK_INCONSISTENT', response.status);
    const outcome = ack.data.data.outcome;
    if (
      (parsed.data.status !== 'succeeded' && outcome === 'confirmed') ||
      (['late_payment_refund_required', 'amount_mismatch'].includes(outcome) &&
        !ack.data.data.refundRequired)
    )
      return fail('dead', 'ACK_INCONSISTENT', response.status);
    return {
      kind: 'delivered',
      httpStatus: response.status,
      errorCode: null,
      ack: ack.data,
    };
  } catch {
    return fail(
      'retry',
      controller.signal.aborted ? 'CALLBACK_TIMEOUT' : 'CALLBACK_NETWORK_ERROR',
    );
  } finally {
    clearTimeout(timer);
  }
}
