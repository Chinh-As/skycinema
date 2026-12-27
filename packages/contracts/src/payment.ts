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
    gateway: z.enum(['simulator', 'momo_sandbox']).optional(),
    gatewayCheckoutUrl: z.string().url().nullable().optional(),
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
export const refundCallbackAckSchema = z.strictObject({
  data: z.strictObject({
    accepted: z.literal(true),
    alreadyProcessed: z.boolean(),
    bookingRef: z.string().min(1),
    refundId: z.string().uuid(),
    refundStatus: z.enum(['pending', 'failed', 'refunded']),
  }),
});
export type RefundCallbackAck = z.infer<typeof refundCallbackAckSchema>;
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
    ack: z
      .union([paymentCallbackAckSchema, refundCallbackAckSchema])
      .nullable(),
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

// --- Refunds (contracts/api-contracts.md §3.3 and §5) ---
export const REFUND_REASONS = [
  'booking_cancelled',
  'booking_expired',
  'showtime_cancelled',
  'amount_mismatch',
] as const;
export const refundReasonSchema = z.enum(REFUND_REASONS);
export type RefundReason = z.infer<typeof refundReasonSchema>;

/** Payment service: `POST /payments/transactions/:paymentId/refund`. */
export const paymentRefundRequestSchema = z
  .object({
    reason: refundReasonSchema,
    amountVnd: z.number().int().positive().max(2147483647).optional(),
  })
  .strict();
export type PaymentRefundRequest = z.infer<typeof paymentRefundRequestSchema>;

/** Deterministic refund key: `refund:<bookingId>:<paymentId>`. */
export function buildRefundIdempotencyKey(
  bookingId: string,
  paymentId: string,
): string {
  return `refund:${bookingId}:${paymentId}`;
}
export const refundIdempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9:_-]{8,128}$/);
export const paymentRefundHeadersSchema = z.object({
  'idempotency-key': refundIdempotencyKeySchema,
});

export const paymentRefundResponseSchema = z.object({
  data: z.object({
    refundId: z.string().uuid(),
    paymentId: z.string().uuid(),
    amountVnd: z.number().int().positive(),
    reason: refundReasonSchema,
    status: z.enum(['pending', 'succeeded', 'failed']),
    completedAtIso: z.string().datetime({ offset: true }).nullable(),
  }),
});
export type PaymentRefundResponse = z.infer<typeof paymentRefundResponseSchema>;
export const refundCallbackPayloadSchema = z.strictObject({
  paymentTransactionId: z.string().uuid(),
  refundId: z.string().uuid(),
  bookingRef: z.string().min(1),
  paymentEventId: z.string().uuid(),
  eventType: z.literal('payment.refunded'),
  status: z.enum(['succeeded', 'failed']),
  amountVnd: z.number().int().positive(),
  reason: refundReasonSchema,
  confirmedAtIso: z.string().datetime({ offset: true }),
});
export type RefundCallbackPayload = z.infer<typeof refundCallbackPayloadSchema>;

/** Core admin API: `POST /admin/bookings/:bookingId/refund`. */
export const adminBookingRefundRequestSchema = z
  .object({
    reason: refundReasonSchema,
    note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional(),
  })
  .strict();
export type AdminBookingRefundRequest = z.infer<
  typeof adminBookingRefundRequestSchema
>;

export const paymentCallbackHeadersSchema = z.object({
  'X-Payment-Timestamp': z.string().regex(/^\d+$/),
  'X-Payment-Signature': z.string().regex(/^sha256=[0-9a-f]{64}$/),
});
