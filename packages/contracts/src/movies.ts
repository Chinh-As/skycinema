import { z } from 'zod';

export const AGE_RATINGS = ['P', 'K', 'T13', 'T16', 'T18'] as const;
export const AGE_RATING_NOTES: Record<(typeof AGE_RATINGS)[number], string> = {
  P: 'Phù hợp với mọi độ tuổi',
  K: 'Dưới 13 tuổi cần xem cùng cha mẹ hoặc người giám hộ',
  T13: 'Dành cho người từ đủ 13 tuổi',
  T16: 'Dành cho người từ đủ 16 tuổi',
  T18: 'Dành cho người từ đủ 18 tuổi',
};
export function genreLabel(name: string) {
  const label = name.trim().replace(/^phim\s+/i, '');
  if (label === name.trim()) return label;
  return label
    .split(' ')
    .map((word, index) => {
      const isAbbreviation = word.length > 1 && word === word.toUpperCase();
      return index === 0 || isAbbreviation ? word : word.toLowerCase();
    })
    .join(' ');
}

export const MOVIE_STATUSES = ['draft', 'active', 'inactive'] as const;
export const RELEASE_STATES = ['now-showing', 'coming-soon'] as const;
export const MOVIE_SORTS = [
  'featured',
  'nextShowtime',
  'releaseDate',
  '-releaseDate',
  'title',
  'duration',
] as const;
export const ADMIN_MOVIE_SORTS = [
  'created',
  '-releaseDate',
  'title',
  'featured',
] as const;
export const ADMIN_MOVIE_CONDITIONS = [
  'now-showing',
  'coming-soon',
  'no-showtimes',
  'featured',
  'missing-media',
] as const;
export const SHOWTIME_FORMATS = ['2D', '3D', 'IMAX'] as const;
export const TIME_SLOT_HOURS = {
  morning: [0, 12],
  afternoon: [12, 17],
  evening: [17, 22],
  late: [22, 24],
} as const;
export const FEATURED_RANK_MAX = 20;
export const MOVIE_PAGE_SIZE_MAX = 100;
export const MOVIE_SUGGESTION_LIMIT = 6;
export const RELATED_MOVIE_LIMIT = 4;
export const LOW_SEATS_RATIO = 0.1;
export const SEAT_AVAILABILITIES = ['low', 'sold-out'] as const;
export const MOVIE_GENRES_MAX = 5;
export const MOVIE_GENRE_FILTER_MAX = 20;

const id = z.uuid();
const IMAGE_URL = /^(https?:\/\/|\/)\S+$/;
const YOUTUBE_VIDEO =
  /^https?:\/\/(?:(?:www|m|music)\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])\S*$/i;
const VIDEO_FILE =
  /^https?:\/\/[^\s/?#]+\/[^\s?#]+\.(?:mp4|webm|ogv)(?:[?#]\S*)?$/i;
const FEATURED_RANK_MESSAGE = `Thứ tự nổi bật từ 1 đến ${FEATURED_RANK_MAX}`;

export function youtubeVideoId(url: string) {
  return url.match(YOUTUBE_VIDEO)?.[1] ?? null;
}

export function isPlayableTrailer(url: string) {
  return youtubeVideoId(url) !== null || VIDEO_FILE.test(url);
}

const optionalText = (max: number) =>
  z.string().trim().max(max, `Tối đa ${max} ký tự`).nullable();

function queryInteger(max: number) {
  return z.preprocess(
    (value) =>
      typeof value === 'string' && /^[1-9][0-9]*$/.test(value)
        ? Number(value)
        : value,
    z.number().int().min(1).max(max),
  );
}

export const movieInputSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, 'Nhập tên phim')
    .max(200, 'Tên phim tối đa 200 ký tự'),
  originalTitle: optionalText(200),
  description: z
    .string()
    .trim()
    .min(1, 'Nhập mô tả phim')
    .max(2000, 'Mô tả tối đa 2000 ký tự'),
  durationMinutes: z
    .number({ error: 'Nhập thời lượng bằng số phút' })
    .int('Thời lượng là số nguyên')
    .min(1, 'Thời lượng từ 1 đến 600 phút')
    .max(600, 'Thời lượng từ 1 đến 600 phút'),
  releaseDate: z.iso.date('Chọn ngày khởi chiếu'),
  ageRating: z.enum(AGE_RATINGS, { error: 'Chọn nhãn tuổi' }),
  status: z.enum(MOVIE_STATUSES, { error: 'Chọn trạng thái' }),
  genreIds: z
    .array(id)
    .min(1, 'Chọn ít nhất một thể loại')
    .max(MOVIE_GENRES_MAX, `Chọn tối đa ${MOVIE_GENRES_MAX} thể loại`)
    .refine((ids) => new Set(ids).size === ids.length, 'Thể loại bị trùng'),
  director: optionalText(200),
  cast: optionalText(500),
  posterUrl: z
    .string()
    .max(500)
    .regex(IMAGE_URL, 'Đường dẫn ảnh bắt đầu bằng http(s):// hoặc /')
    .nullable(),
  backdropUrl: z
    .string()
    .max(500)
    .regex(IMAGE_URL, 'Đường dẫn ảnh bắt đầu bằng http(s):// hoặc /')
    .nullable(),
  trailerUrl: z
    .string()
    .max(500)
    .refine(
      isPlayableTrailer,
      'Dán link một video YouTube hoặc link file .mp4, .webm, .ogv',
    )
    .nullable(),
  featuredRank: z
    .number({ error: 'Thứ tự nổi bật là số' })
    .int('Thứ tự nổi bật là số nguyên')
    .min(1, FEATURED_RANK_MESSAGE)
    .max(FEATURED_RANK_MAX, FEATURED_RANK_MESSAGE)
    .nullable(),
});
export const movieUpdateSchema = movieInputSchema
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    'Không có trường nào để sửa',
  );

export const genreNameSchema = z
  .string()
  .trim()
  .min(1, 'Nhập tên thể loại')
  .max(50, 'Tên thể loại tối đa 50 ký tự');
export const genreInputSchema = z.strictObject({ name: genreNameSchema });

export const movieParamsSchema = z.object({ movieId: id });
export const genreParamsSchema = z.object({ genreId: id });

const genreFilter = z.preprocess(
  (value) => (typeof value === 'string' ? value.split(',') : value),
  z
    .array(id)
    .max(MOVIE_GENRE_FILTER_MAX)
    .transform((ids) => [...new Set(ids)])
    .optional(),
);

export const movieListQuerySchema = z.strictObject({
  releaseState: z.enum(RELEASE_STATES).default('now-showing'),
  q: z.string().trim().max(100).optional(),
  genreId: genreFilter,
  cinemaId: id.optional(),
  date: z.iso.date().optional(),
  format: z.enum(SHOWTIME_FORMATS).optional(),
  timeSlot: z
    .enum(Object.keys(TIME_SLOT_HOURS) as [keyof typeof TIME_SLOT_HOURS])
    .optional(),
  sort: z.enum(MOVIE_SORTS).optional(),
  page: queryInteger(1_000_000).default(1),
  pageSize: queryInteger(MOVIE_PAGE_SIZE_MAX).default(12),
});
export const movieSuggestQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(100),
});
export const adminMovieListQuerySchema = z.strictObject({
  q: z.string().trim().max(100).optional(),
  genreId: id.optional(),
  status: z.enum(MOVIE_STATUSES).optional(),
  condition: z.enum(ADMIN_MOVIE_CONDITIONS).optional(),
  sort: z.enum(ADMIN_MOVIE_SORTS).default('created'),
  page: queryInteger(1_000_000).default(1),
  pageSize: queryInteger(MOVIE_PAGE_SIZE_MAX).default(20),
});

export const genreSchema = z.object({
  id,
  name: z.string(),
  slug: z.string(),
});
export const nextShowtimeSchema = z.object({
  id,
  startsAtIso: z.iso.datetime(),
  cinemaName: z.string(),
});
export const movieSchema = z.object({
  id,
  title: z.string(),
  originalTitle: z.string().nullable(),
  description: z.string(),
  durationMinutes: z.number().int(),
  releaseDate: z.iso.date(),
  ageRating: z.enum(AGE_RATINGS),
  status: z.enum(MOVIE_STATUSES),
  releaseState: z.enum(RELEASE_STATES),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  trailerUrl: z.string().nullable(),
  director: z.string().nullable(),
  cast: z.string().nullable(),
  featuredRank: z.number().int().nullable(),
  genres: z.array(genreSchema),
  nextShowtime: nextShowtimeSchema.nullable().optional(),
});
export const adminMovieSchema = movieSchema.extend({
  showtimeCount: z.number().int().nonnegative(),
  upcomingShowtimeCount: z.number().int().nonnegative().optional(),
  upcomingBookingCount: z.number().int().nonnegative().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const adminGenreSchema = genreSchema.extend({
  movieCount: z.number().int().nonnegative(),
});

const paginationSchema = z.object({
  page: z.number().int().positive(),
  pageSize: z.number().int().min(1).max(MOVIE_PAGE_SIZE_MAX),
  total: z.number().int().nonnegative(),
});
export const movieListResponseSchema = z.object({
  data: z.array(movieSchema),
  pagination: paginationSchema,
});
export const showtimeOptionsSchema = z.object({
  dates: z.array(z.iso.date()),
  cinemas: z.array(z.object({ id: z.uuid(), name: z.string() })),
  movies: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      dates: z.array(z.iso.date()),
    }),
  ),
});
export const showtimeOptionsResponseSchema = z.object({
  data: showtimeOptionsSchema,
});
export const seatAvailabilityQuerySchema = z.object({
  cinemaId: z.uuid().optional(),
  movieId: z.uuid().optional(),
  date: z.iso.date().optional(),
});
export const seatAvailabilityResponseSchema = z.object({
  data: z.array(
    z.object({
      showtimeId: z.uuid(),
      availability: z.enum(SEAT_AVAILABILITIES),
    }),
  ),
});
export const movieItemsResponseSchema = z.object({
  data: z.array(movieSchema),
});
export const movieResponseSchema = z.object({ data: movieSchema });
export const genreListResponseSchema = z.object({ data: z.array(genreSchema) });
export const adminMovieListResponseSchema = z.object({
  data: z.array(adminMovieSchema),
  pagination: paginationSchema,
});
export const adminMovieResponseSchema = z.object({ data: adminMovieSchema });
export const adminGenreListResponseSchema = z.object({
  data: z.array(adminGenreSchema),
});
export const adminGenreResponseSchema = z.object({ data: adminGenreSchema });

export type MovieInput = z.infer<typeof movieInputSchema>;
export type MovieUpdate = z.infer<typeof movieUpdateSchema>;
export type MovieListQuery = z.infer<typeof movieListQuerySchema>;
export type AdminMovieListQuery = z.infer<typeof adminMovieListQuerySchema>;
export type MovieDto = z.infer<typeof movieSchema>;
export type AdminMovieDto = z.infer<typeof adminMovieSchema>;
export type NextShowtimeDto = z.infer<typeof nextShowtimeSchema>;
export type GenreDto = z.infer<typeof genreSchema>;
export type AdminGenreDto = z.infer<typeof adminGenreSchema>;
export type ShowtimeOptionsDto = z.infer<typeof showtimeOptionsSchema>;
export type SeatAvailabilityQuery = z.infer<typeof seatAvailabilityQuerySchema>;
export type SeatAvailability = (typeof SEAT_AVAILABILITIES)[number];
export type AdminMovieSort = (typeof ADMIN_MOVIE_SORTS)[number];
export type AdminMovieCondition = (typeof ADMIN_MOVIE_CONDITIONS)[number];
export type MovieSort = (typeof MOVIE_SORTS)[number];
export type TimeSlotValue = keyof typeof TIME_SLOT_HOURS;
