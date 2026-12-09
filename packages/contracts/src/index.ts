import { z } from 'zod';

export * from './cinemas';
export const healthSchema = z.object({
  data: z.object({ service: z.string(), status: z.literal('ok') }),
});
export type HealthResponse = z.infer<typeof healthSchema>;

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
  requestId: z.string(),
});
export type ErrorResponse = z.infer<typeof errorSchema>;

export const seatTypeSchema = z.enum(['standard', 'vip', 'couple']);
export type SeatTypeDto = z.infer<typeof seatTypeSchema>;

export const seatStatusSchema = z.enum([
  'available',
  'held_by_me',
  'held_by_other',
  'sold',
]);
export type SeatStatusDto = z.infer<typeof seatStatusSchema>;

export const seatLayoutItemSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  row: z.string().min(1),
  col: z.number().int().positive(),
  type: seatTypeSchema,
  priceVnd: z.number().int().nonnegative(),
  seatCount: z.union([z.literal(1), z.literal(2)]),
  pairId: z.string().min(1).optional(),
});
export type SeatLayoutItem = z.infer<typeof seatLayoutItemSchema>;

export const showtimeLayoutSchema = z.object({
  showtimeId: z.string().min(1),
  movieId: z.string().min(1),
  movieTitle: z.string().min(1),
  ageRating: z.string().min(1),
  formatLabel: z.string().min(1),
  durationMinutes: z.number().int().positive(),
  cinemaId: z.string().min(1),
  cinemaName: z.string().min(1),
  roomName: z.string().min(1),
  startsAtIso: z.string().datetime({ offset: true }),
  rows: z.array(z.string().min(1)).min(1),
  seats: z.array(seatLayoutItemSchema).min(1),
});
export type ShowtimeLayout = z.infer<typeof showtimeLayoutSchema>;

export const seatMapItemSchema = seatLayoutItemSchema.extend({
  status: seatStatusSchema,
});
export type SeatMapItem = z.infer<typeof seatMapItemSchema>;

export const seatHoldSummarySchema = z.object({
  holdId: z.string().uuid(),
  showtimeId: z.string().min(1),
  seatIds: z.array(z.string().min(1)).min(1),
  expiresAtIso: z.string().datetime({ offset: true }),
  subtotalVnd: z.number().int().nonnegative(),
});
export type SeatHoldSummary = z.infer<typeof seatHoldSummarySchema>;

export const showtimeSeatsResponseSchema = z.object({
  data: showtimeLayoutSchema.extend({
    onlineBookingClosed: z.boolean(),
    serverNowIso: z.string().datetime({ offset: true }),
    layoutSource: z.enum(['cinemas_api', 'seeded_fallback']),
    seats: z.array(seatMapItemSchema).min(1),
    activeHold: seatHoldSummarySchema.nullable(),
  }),
});
export type ShowtimeSeatsResponse = z.infer<typeof showtimeSeatsResponseSchema>;

export const createSeatHoldRequestSchema = z.object({
  seatIds: z
    .array(z.string().trim().min(1, 'Mã ghế không hợp lệ'))
    .min(1, 'Vui lòng chọn ít nhất 1 ghế trước khi giữ chỗ.')
    .max(8, 'Tối đa 8 chỗ mỗi lượt đặt.'),
});
export type CreateSeatHoldRequest = z.infer<typeof createSeatHoldRequestSchema>;

export const createSeatHoldResponseSchema = z.object({
  data: z.object({
    holdId: z.string().uuid(),
    showtimeId: z.string().min(1),
    seatIds: z.array(z.string().min(1)).min(1),
    seatCodes: z.array(z.string().min(1)).min(1),
    expiresAtIso: z.string().datetime({ offset: true }),
    serverNowIso: z.string().datetime({ offset: true }),
    subtotalVnd: z.number().int().nonnegative(),
  }),
});
export type CreateSeatHoldResponse = z.infer<
  typeof createSeatHoldResponseSchema
>;

export const releaseSeatHoldResponseSchema = z.object({
  data: z.object({
    released: z.literal(true),
    holdId: z.string().uuid(),
    status: z.enum(['released', 'expired']),
  }),
});
export type ReleaseSeatHoldResponse = z.infer<
  typeof releaseSeatHoldResponseSchema
>;

export const seatConflictDetailsSchema = z.object({
  conflictSeatCodes: z.array(z.string()),
  conflictSeatIds: z.array(z.string()),
});
export type SeatConflictDetails = z.infer<typeof seatConflictDetailsSchema>;

export const paymentTransactionRequestSchema = z.object({
  bookingRef: z.string().trim().min(6).max(64),
  amountVnd: z.number().int().positive(),
  currency: z.literal('VND'),
  expiresAtIso: z.string().datetime({ offset: true }),
  description: z.string().trim().min(1).max(200),
  idempotencyKey: z.string().trim().min(8).max(128),
});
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

export const paymentCallbackPayloadSchema = z.object({
  paymentTransactionId: z.string().trim().min(1),
  bookingRef: z.string().trim().min(6).max(64),
  paymentEventId: z.string().trim().min(8).max(128),
  status: z.enum(['succeeded', 'failed']),
  amountVnd: z.number().int().nonnegative(),
  confirmedAtIso: z.string().datetime({ offset: true }),
});
export type PaymentCallbackPayload = z.infer<
  typeof paymentCallbackPayloadSchema
>;

export const paymentCallbackHandlingOutcomeSchema = z.enum([
  'confirmed',
  'failed_expired_or_cancelled',
  'late_payment_refund_required',
  'amount_mismatch',
  'booking_not_found',
]);
export type PaymentCallbackHandlingOutcome = z.infer<
  typeof paymentCallbackHandlingOutcomeSchema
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
    outcome: paymentCallbackHandlingOutcomeSchema,
    refundRequired: z.boolean(),
  }),
});
export type PaymentCallbackAck = z.infer<typeof paymentCallbackAckSchema>;
