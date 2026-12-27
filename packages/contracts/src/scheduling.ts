import { z } from 'zod';
import { cinemasListQuerySchema } from './cinemas';

const id = z.uuid();
const format = z.enum(['2D', '3D', 'IMAX']);
const status = z.enum([
  'draft',
  'on_sale',
  'started',
  'completed',
  'cancelled',
]);
const time = z.iso.time({ precision: -1 });
const money = z.int().min(0).max(2147483647);
// Payment stores the entire order in one int4: 8 seats and at most 20 x 10 combos.
export const MAX_CINEMA_UNIT_PRICE = Math.floor(2147483647 / (8 + 20 * 10));
const ticketPrice = z.int().min(1).max(MAX_CINEMA_UNIT_PRICE);
const categories = z.strictObject({
  adult: ticketPrice,
  adultCouple: ticketPrice,
  student: ticketPrice,
  studentCouple: ticketPrice,
});
export const priceSheetSchema = z.union([
  categories,
  z.strictObject({
    standard: ticketPrice,
    vip: ticketPrice,
    couple: ticketPrice,
  }),
]);
export const ticketLabels = {
  adult: 'Người lớn',
  adultCouple: 'Người lớn đôi',
  student: 'HSSV-U22',
  studentCouple: 'HSSV-U22 đôi',
} as const;
export const ticketTypes = [
  'adult',
  'adultCouple',
  'student',
  'studentCouple',
] as const;
export function ticketPrices(prices: ScheduleItem['prices']) {
  const adult = prices.adult ?? prices.standard ?? prices.vip;
  const adultCouple = prices.adultCouple ?? prices.couple;
  return {
    adult,
    adultCouple,
    student: prices.student ?? adult,
    studentCouple: prices.studentCouple ?? adultCouple,
  };
}
export const defaultPricesResponseSchema = z.object({
  data: priceSheetSchema.nullable(),
});
export const showtimeInputSchema = z.strictObject({
  movieId: id,
  roomId: id,
  startsAtIso: z.iso.datetime({ offset: true }),
  format,
});
export const showtimePatchSchema = z.union([
  showtimeInputSchema.partial().refine((v) => Object.keys(v).length > 0),
  z.strictObject({ status }),
]);
export const scheduleQuerySchema = cinemasListQuerySchema.extend({
  cinemaId: id.optional(),
  movieId: id.optional(),
  format: format.optional(),
  date: z.iso.date().optional(),
  fromTime: time.optional(),
  toTime: time.optional(),
});
export const adminScheduleQuerySchema = scheduleQuerySchema.extend({
  status: z.union([status, z.literal('overdue')]).optional(),
});
export const cancellationPreviewSchema = z.object({
  data: z.object({
    bookingCount: z.int().nonnegative(),
    checkedInTickets: z.int().nonnegative(),
    refundAmountVnd: z.int().nonnegative(),
  }),
});
export const scheduleIdSchema = z.object({ id });
export const cancelShowtimeRequestSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(10, 'Vui lòng nhập lý do sự cố ít nhất 10 ký tự.')
    .max(500),
});
export const cancelShowtimeResponseSchema = z.object({
  data: z.object({
    showtimeId: id,
    status: z.literal('cancelled'),
    reason: z.string(),
    cancelledAtIso: z.iso.datetime(),
    alreadyCancelled: z.boolean(),
    cancelledBookings: z.int().nonnegative(),
    releasedHolds: z.int().nonnegative(),
    refundJobs: z.int().nonnegative(),
  }),
});
export const cinemaFilterSchema = cinemasListQuerySchema.extend({
  cinemaId: id,
});
export const scheduleItemSchema = showtimeInputSchema.extend({
  id,
  cinemaId: id,
  cinemaName: z.string(),
  roomName: z.string(),
  movieTitle: z.string(),
  ageRating: z.enum(['P', 'K', 'T13', 'T16', 'T18']),
  durationMinutes: z.number().int().positive(),
  posterUrl: z.string().nullable(),
  endsAtIso: z.iso.datetime(),
  status,
  minPriceVnd: money.nullable(),
  onlineBookingClosed: z.boolean(),
  capacityAtSale: z.number().nullable(),
  cancellationReason: z.string().nullable().optional(),
  // Keep legacy prices visible in the admin list so drafts can be corrected.
  prices: z
    .object({ ...categories.shape, standard: money, vip: money, couple: money })
    .partial(),
});
export const comboInputSchema = z.strictObject({
  cinemaId: id,
  code: z
    .string()
    .trim()
    .max(32)
    .regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  priceVnd: money.max(MAX_CINEMA_UNIT_PRICE),
  isActive: z.boolean().default(true),
});
export const comboPatchSchema = comboInputSchema
  .omit({ cinemaId: true })
  .extend({ description: z.string().trim().max(500), isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0);
export const cinemaComboSchema = comboInputSchema.extend({
  id,
  priceVnd: money,
});
export const filmOptionSchema = z.object({
  tmdbId: z.number().int().positive().nullable().optional(),
  status: z.enum(['active', 'draft']).optional(),
  releaseDate: z.iso.date(),
  id,
  title: z.string(),
  durationMinutes: z.number(),
});
function page<T extends z.ZodType>(item: T) {
  return z.object({
    data: z.array(item),
    pagination: z.object({
      page: z.number(),
      pageSize: z.number(),
      total: z.number(),
    }),
  });
}
export const scheduleListSchema = page(scheduleItemSchema);
export const adminScheduleListSchema = scheduleListSchema.extend({
  serverNowIso: z.iso.datetime(),
  salesCutoffMs: z.int().nonnegative(),
});
export const comboListSchema = page(cinemaComboSchema);
export const filmOptionsSchema = page(filmOptionSchema);
export const scheduleResponseSchema = z.object({ data: scheduleItemSchema });
export const comboResponseSchema = z.object({ data: cinemaComboSchema });
export type ScheduleItem = z.infer<typeof scheduleItemSchema>;
export type CinemaCombo = z.infer<typeof cinemaComboSchema>;
export type ScheduleQuery = z.infer<typeof adminScheduleQuerySchema>;
export type PriceSheet = z.infer<typeof priceSheetSchema>;
export type ShowtimeInput = z.infer<typeof showtimeInputSchema>;
export type ShowtimePatch = z.infer<typeof showtimePatchSchema>;
