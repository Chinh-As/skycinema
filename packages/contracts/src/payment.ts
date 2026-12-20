import { z } from 'zod';
// Shape matches Thai's API note and PR #2. Extract to this module when reconciling the unmerged PR.
export const paymentTransactionRequestSchema = z
  .object({
    bookingRef: z.string().trim().min(6).max(64),
    amountVnd: z.number().int().positive().max(2147483647),
    currency: z.literal('VND'),
    expiresAtIso: z.string().datetime({ offset: true }),
    description: z.string().trim().min(1).max(200),
    idempotencyKey: z.string().trim().min(8).max(128),
  })
  .strict();
export type PaymentTransactionRequest = z.infer<
  typeof paymentTransactionRequestSchema
>;
export const paymentTransactionResponseSchema = z.object({
  data: z.object({
    paymentTransactionId: z.string().trim().min(1),
    bookingRef: z.string().trim().min(6).max(64),
    amountVnd: z.number().int().positive(),
    currency: z.literal('VND'),
    status: z.enum(['pending', 'succeeded', 'failed', 'expired']),
    checkoutUrl: z.string().url(),
    expiresAtIso: z.string().datetime({ offset: true }),
  }),
});
export type PaymentTransactionResponse = z.infer<
  typeof paymentTransactionResponseSchema
>;

// Callback envelope/ACK follows Thai's api.md; Node-only signing lives in a separate subpath.
export const paymentCallbackPayloadSchema = z.object({
  paymentTransactionId: z.string().trim().min(1),
  bookingRef: z.string().trim().min(6).max(64),
  paymentEventId: z.string().trim().min(8).max(128),
  status: z.enum(['succeeded', 'failed', 'expired']),
  amountVnd: z.number().int().nonnegative(),
  confirmedAtIso: z.string().datetime({ offset: true }),
});
export type PaymentCallbackPayload = z.infer<
  typeof paymentCallbackPayloadSchema
>;
export const paymentCallbackAckSchema = z.object({
  data: z.object({
    accepted: z.boolean(),
    alreadyProcessed: z.boolean(),
    bookingRef: z.string().trim().min(6).max(64),
    bookingStatus: z.enum([
      'pending_payment',
      'confirmed',
      'cancelled',
      'expired',
      'unknown',
    ]),
    outcome: z.enum([
      'confirmed',
      'failed_expired_or_cancelled',
      'late_payment_refund_required',
      'amount_mismatch',
      'booking_not_found',
    ]),
    refundRequired: z.boolean(),
  }),
});
export type PaymentCallbackAck = z.infer<typeof paymentCallbackAckSchema>;
export const paymentSimulationRequestSchema = z
  .object({ status: z.enum(['succeeded', 'failed']) })
  .strict();
export const paymentCompletionResponseSchema = z.object({
  data: z.object({
    paymentTransactionId: z.string().uuid(),
    paymentEventId: z.string().uuid(),
    status: z.enum(['succeeded', 'failed']),
    deliveryStatus: z.string(),
    alreadyRecorded: z.boolean(),
  }),
});
export const paymentCallbackEventResponseSchema = z.object({
  data: z.object({
    id: z.string().uuid(),
    paymentTransactionId: z.string().uuid(),
    deliveryStatus: z.enum([
      'pending',
      'sending',
      'retry_wait',
      'delivered',
      'dead',
    ]),
    attemptCount: z.number().int().nonnegative(),
    maxAttempts: z.number().int().positive(),
    refundRequired: z.boolean(),
    ack: paymentCallbackAckSchema.nullable(),
    lastErrorCode: z.string().nullable(),
    nextAttemptAtIso: z.string().nullable(),
    deliveredAtIso: z.string().nullable(),
    attempts: z.array(
      z.object({
        attemptNo: z.number().int().positive(),
        status: z.string(),
        httpStatus: z.number().nullable(),
        errorCode: z.string().nullable(),
      }),
    ),
  }),
});

export const paymentCallbackHeadersSchema = z.object({
  'X-Payment-Timestamp': z.string().regex(/^\d+$/),
  'X-Payment-Signature': z.string().regex(/^sha256=[0-9a-f]{64}$/),
});
