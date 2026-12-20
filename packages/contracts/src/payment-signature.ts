import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULT_CALLBACK_TOLERANCE_SECONDS = 300;

export function signPaymentCallback(
  rawBody: string,
  timestampSec: number,
  secret: string,
): { timestampHeader: string; signatureHeader: string } {
  if (!secret || !Number.isSafeInteger(timestampSec) || timestampSec < 0)
    throw Error('Invalid callback signing inputs');
  const timestamp = String(timestampSec);
  return {
    timestampHeader: timestamp,
    signatureHeader:
      'sha256=' +
      createHmac('sha256', secret)
        .update(timestamp + '.' + rawBody, 'utf8')
        .digest('hex'),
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
        | 'INVALID_CONFIGURATION'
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
  if (!timestampHeader || !signatureHeader)
    return { ok: false, reason: 'MISSING_HEADERS' };
  if (
    !secret ||
    !Number.isSafeInteger(nowEpochSec) ||
    !Number.isFinite(toleranceSeconds) ||
    toleranceSeconds < 0
  )
    return { ok: false, reason: 'INVALID_CONFIGURATION' };
  if (!/^\d+$/.test(timestampHeader))
    return { ok: false, reason: 'INVALID_TIMESTAMP' };
  const timestampSec = Number(timestampHeader);
  if (!Number.isSafeInteger(timestampSec) || timestampSec < 0)
    return { ok: false, reason: 'INVALID_TIMESTAMP' };
  if (Math.abs(nowEpochSec - timestampSec) > toleranceSeconds)
    return { ok: false, reason: 'TIMESTAMP_OUT_OF_WINDOW' };
  const match = /^sha256=([0-9a-f]{64})$/.exec(signatureHeader);
  if (!match?.[1]) return { ok: false, reason: 'INVALID_SIGNATURE_FORMAT' };
  const expected = createHmac('sha256', secret)
    .update(timestampHeader + '.' + rawBody, 'utf8')
    .digest();
  if (!timingSafeEqual(Buffer.from(match[1], 'hex'), expected))
    return { ok: false, reason: 'SIGNATURE_MISMATCH' };
  return { ok: true, timestampSec };
}
