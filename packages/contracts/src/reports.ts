import { z } from 'zod';

/** Calendar date `YYYY-MM-DD` (reporting windows use `Asia/Ho_Chi_Minh`). */
export const reportDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có định dạng YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
    );
  }, 'Ngày không hợp lệ');

export const reportGranularitySchema = z.enum(['day', 'month']);
export type ReportGranularity = z.infer<typeof reportGranularitySchema>;

const reportRangeFields = {
  from: reportDateSchema,
  to: reportDateSchema,
  cinemaId: z.string().uuid('Mã rạp không hợp lệ.').optional(),
  movieId: z.string().uuid('Mã phim không hợp lệ.').optional(),
};

function hasOrderedRange(value: { from: string; to: string }): boolean {
  return value.from <= value.to;
}
const orderedRangeIssue = {
  message: 'Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc',
  path: ['from'],
};

export const reportsSummaryQuerySchema = z
  .strictObject({
    ...reportRangeFields,
    granularity: reportGranularitySchema.default('day'),
  })
  .refine(hasOrderedRange, orderedRangeIssue);
export type ReportsSummaryQuery = z.infer<typeof reportsSummaryQuerySchema>;

export const reportsExportQuerySchema = z
  .strictObject(reportRangeFields)
  .refine(hasOrderedRange, orderedRangeIssue);
export type ReportsExportQuery = z.infer<typeof reportsExportQuerySchema>;

const vndSchema = z.number().int().nonnegative();
const countSchema = z.number().int().nonnegative();
const percentSchema = z.number().min(0).max(100);

export const reportKpisSchema = z.object({
  revenueVnd: vndSchema,
  ticketsSold: countSchema,
  occupancyRatePct: percentSchema,
  occupiedSeats: countSchema.optional(),
  totalCapacity: countSchema.optional(),
  comboRevenueVnd: vndSchema,
  comboAttachRatePct: percentSchema,
});
export type ReportKpis = z.infer<typeof reportKpisSchema>;

export const reportSeriesPointSchema = z.object({
  /** `YYYY-MM-DD` for day granularity, `YYYY-MM` for month granularity. */
  period: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/),
  revenueVnd: vndSchema,
  ticketsSold: countSchema,
  comboRevenueVnd: vndSchema,
});
export type ReportSeriesPoint = z.infer<typeof reportSeriesPointSchema>;

export const reportTopMovieSchema = z.object({
  movieId: z.string().min(1),
  title: z.string().min(1),
  revenueVnd: vndSchema,
  ticketsSold: countSchema,
});
export type ReportTopMovie = z.infer<typeof reportTopMovieSchema>;

export const reportTopCinemaSchema = z.object({
  cinemaId: z.string().uuid(),
  name: z.string().min(1),
  revenueVnd: vndSchema,
  ticketsSold: countSchema,
});
export type ReportTopCinema = z.infer<typeof reportTopCinemaSchema>;

export const reportFiltersResponseSchema = z.object({
  data: z.object({
    cinemas: z.array(
      reportTopCinemaSchema.pick({ cinemaId: true, name: true }),
    ),
    movies: z.array(
      z.object({ movieId: z.string().uuid(), title: z.string().min(1) }),
    ),
  }),
});
export type ReportFiltersResponse = z.infer<typeof reportFiltersResponseSchema>;

export const reportsSummaryResponseSchema = z.object({
  data: z.object({
    kpis: reportKpisSchema,
    series: z.array(reportSeriesPointSchema),
    topMovies: z.array(reportTopMovieSchema),
    topCinemas: z.array(reportTopCinemaSchema),
  }),
});
export type ReportsSummaryResponse = z.infer<
  typeof reportsSummaryResponseSchema
>;
