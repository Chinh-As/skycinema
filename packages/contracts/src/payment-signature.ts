import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULT_CALLBACK_TOLERANCE_SECONDS = 300;

export function signPaymentCallback(
  rawBody: string,
  timestampSec: number,
  secret: string,
): { timestampHeader: string; signatureHeader: string } {
  const timestamp = String(Math.trunc(timestampSec));
  const payload = `${timestamp}.${rawBody}`;
  const digest = createHmac('sha256', secret).update(payload).digest('hex');
  return {
    timestampHeader: timestamp,
    signatureHeader: `sha256=${digest}`,
  };
}

export interface VerifyPaymentCallbackOptions {
  rawBody: string;
  timestampHeader: string | undefined;
  signatureHeader: string | undefined;
  secret: string;
  nowEpochSec?: number;
  toleranceSeconds?: number;
}

export type VerifyPaymentCallbackResult =
  | { ok: true; timestampSec: number }
  | {
      ok: false;
      reason:
        | 'MISSING_HEADERS'
        | 'INVALID_TIMESTAMP'
        | 'TIMESTAMP_OUT_OF_WINDOW'
        | 'INVALID_SIGNATURE_FORMAT'
        | 'SIGNATURE_MISMATCH';
    };

export function verifyPaymentCallbackSignature(
  options: VerifyPaymentCallbackOptions,
): VerifyPaymentCallbackResult {
  const {
    rawBody,
    timestampHeader,
    signatureHeader,
    secret,
    nowEpochSec = Math.floor(Date.now() / 1000),
    toleranceSeconds = DEFAULT_CALLBACK_TOLERANCE_SECONDS,
  } = options;

  if (!timestampHeader || !signatureHeader) {
    return { ok: false, reason: 'MISSING_HEADERS' };
  }

  if (!/^\d+$/.test(timestampHeader.trim())) {
    return { ok: false, reason: 'INVALID_TIMESTAMP' };
  }

  const timestampSec = Number.parseInt(timestampHeader.trim(), 10);
  if (Math.abs(nowEpochSec - timestampSec) > toleranceSeconds) {
    return { ok: false, reason: 'TIMESTAMP_OUT_OF_WINDOW' };
  }

  const normalizedSig = signatureHeader.trim();
  const match = /^sha256=([0-9a-f]{64})$/.exec(normalizedSig);
  if (!match) {
    return { ok: false, reason: 'INVALID_SIGNATURE_FORMAT' };
  }

  const expectedHex = createHmac('sha256', secret)
    .update(`${timestampSec}.${rawBody}`)
    .digest('hex');

  const actualBuf = Buffer.from(match[1], 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'SIGNATURE_MISMATCH' };
  }

  return { ok: true, timestampSec };
}
