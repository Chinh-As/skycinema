import { createHash, timingSafeEqual } from 'node:crypto';
import type { PaymentTransactionRequest } from '@skycinema/contracts';
export function matchesServiceSecret(
  actual: string | undefined,
  expected: string,
) {
  if (!actual || !expected) return false;
  return timingSafeEqual(
    createHash('sha256').update(actual).digest(),
    createHash('sha256').update(expected).digest(),
  );
}
export function paymentRequestHash(input: PaymentTransactionRequest) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        bookingRef: input.bookingRef,
        amountVnd: input.amountVnd,
        currency: input.currency,
        expiresAtIso: new Date(input.expiresAtIso).toISOString(),
        description: input.description,
      }),
    )
    .digest('hex');
}
