import { z } from 'zod';
import { AGE_RATINGS } from '../../../components/ui/age-rating-badge';
import { DATE_PATTERN } from '../movie-filters';

export const MOVIE_STATUSES = ['active', 'draft', 'inactive'] as const;

export const MOVIE_STATUS_LABELS: Record<
  (typeof MOVIE_STATUSES)[number],
  string
> = {
  active: 'Đang hoạt động',
  draft: 'Nháp',
  inactive: 'Ngừng hoạt động',
};

export const FEATURED_RANK_MAX = 20;
const FEATURED_RANK_MESSAGE = `Thứ tự nổi bật từ 1 đến ${FEATURED_RANK_MAX}`;

const IMAGE_URL = /^(https?:\/\/|\/)\S+$/;
const HTTP_URL = /^https?:\/\/\S+$/;

const optionalText = (max: number) =>
  z.string().trim().max(max, `Tối đa ${max} ký tự`).nullable();

export const movieInputSchema = z.object({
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
  releaseDate: z.string().regex(DATE_PATTERN, 'Chọn ngày khởi chiếu'),
  ageRating: z.enum(AGE_RATINGS, { error: 'Chọn nhãn tuổi' }),
  status: z.enum(MOVIE_STATUSES, { error: 'Chọn trạng thái' }),
  genreIds: z
    .array(z.string().min(1))
    .min(1, 'Chọn ít nhất một thể loại')
    .max(5, 'Chọn tối đa 5 thể loại'),
  director: optionalText(200),
  cast: optionalText(500),
  posterUrl: z
    .string()
    .regex(IMAGE_URL, 'Đường dẫn ảnh bắt đầu bằng http(s):// hoặc /')
    .nullable(),
  backdropUrl: z
    .string()
    .regex(IMAGE_URL, 'Đường dẫn ảnh bắt đầu bằng http(s):// hoặc /')
    .nullable(),
  trailerUrl: z
    .string()
    .regex(HTTP_URL, 'URL trailer bắt đầu bằng http:// hoặc https://')
    .nullable(),
  featuredRank: z
    .number({ error: 'Thứ tự nổi bật là số' })
    .int('Thứ tự nổi bật là số nguyên')
    .min(1, FEATURED_RANK_MESSAGE)
    .max(FEATURED_RANK_MAX, FEATURED_RANK_MESSAGE)
    .nullable(),
});

export type MovieInput = z.infer<typeof movieInputSchema>;

const blankToNull = (value: string) => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const toNumber = (value: string) =>
  value.trim() === '' ? Number.NaN : Number(value);

export const movieFormSchema = z
  .object({
    title: z.string(),
    originalTitle: z.string(),
    description: z.string(),
    durationMinutes: z.string(),
    releaseDate: z.string(),
    ageRating: z.string(),
    status: z.string(),
    genreIds: z.array(z.string()),
    director: z.string(),
    cast: z.string(),
    posterUrl: z.string(),
    backdropUrl: z.string(),
    trailerUrl: z.string(),
    featuredRank: z.string(),
  })
  .transform((values) => ({
    ...values,
    originalTitle: blankToNull(values.originalTitle),
    durationMinutes: toNumber(values.durationMinutes),
    director: blankToNull(values.director),
    cast: blankToNull(values.cast),
    posterUrl: blankToNull(values.posterUrl),
    backdropUrl: blankToNull(values.backdropUrl),
    trailerUrl: blankToNull(values.trailerUrl),
    featuredRank:
      values.featuredRank.trim() === '' ? null : toNumber(values.featuredRank),
  }))
  .pipe(movieInputSchema);

export type MovieFormValues = z.input<typeof movieFormSchema>;

export const genreNameSchema = z
  .string()
  .trim()
  .min(1, 'Nhập tên thể loại')
  .max(50, 'Tên thể loại tối đa 50 ký tự');
