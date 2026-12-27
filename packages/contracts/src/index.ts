import { z } from 'zod';
import { paymentCallbackAckSchema } from './payment';

export * from './assistant';
export * from './auth';
export * from './auth-email';
export * from './cinemas';
export * from './movies';
export * from './scheduling';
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
  'unavailable',
]);
export type SeatStatusDto = z.infer<typeof seatStatusSchema>;

export const seatLayoutItemSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  row: z.string().min(1),
  col: z.number().int().positive(),
  type: seatTypeSchema,
  priceVnd: z.number().int().nonnegative(),
  studentPriceVnd: z.number().int().positive().optional(),
  seatCount: z.union([z.literal(1), z.literal(2)]),
  pairId: z.string().min(1).optional(),
  isAvailable: z.boolean().optional(),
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
  studentSeatIds: z.array(z.string().trim().min(1)).max(8).optional(),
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
  studentSeatIds: z.array(z.string().trim().min(1)).max(8).optional(),
  seatIds: z
    .array(z.string().trim().min(1, 'Mã ghế không hợp lệ'))
    .min(1, 'Vui lòng chọn ít nhất 1 ghế trước khi giữ chỗ.')
    .max(8, 'Tối đa 8 chỗ mỗi lượt đặt.'),
  expectedTicketCount: z
    .number()
    .int('Số vé phải là số nguyên.')
    .min(1, 'Số vé tối thiểu là 1.')
    .max(8, 'Tối đa 8 vé mỗi lượt đặt.')
    .optional(),
});
export type CreateSeatHoldRequest = z.infer<typeof createSeatHoldRequestSchema>;

export const createSeatHoldResponseSchema = z.object({
  data: z.object({
    holdId: z.string().uuid(),
    showtimeId: z.string().min(1),
    seatIds: z.array(z.string().min(1)).min(1),
    studentSeatIds: z.array(z.string().trim().min(1)).max(8).optional(),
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

export const paymentCallbackHandlingOutcomeSchema =
  paymentCallbackAckSchema.shape.data.shape.outcome;
export type PaymentCallbackHandlingOutcome = z.infer<
  typeof paymentCallbackHandlingOutcomeSchema
>;

export * from './demo-email';

export * from './payment';

export * from './bookings';
export * from './reports';
export * from './notifications';
