import { z } from 'zod';
import {
  movieInputSchema,
  type AdminMovieCondition,
  type AdminMovieSort,
} from '@skycinema/contracts';

export const MOVIE_STATUSES = ['active', 'draft', 'inactive'] as const;

export const MOVIE_STATUS_LABELS: Record<
  (typeof MOVIE_STATUSES)[number],
  string
> = {
  active: 'Đang hoạt động',
  draft: 'Nháp',
  inactive: 'Ngừng hoạt động',
};

export const MOVIE_CONDITION_LABELS: Record<AdminMovieCondition, string> = {
  'now-showing': 'Đang chiếu',
  'coming-soon': 'Sắp chiếu',
  'no-showtimes': 'Chưa có suất',
  featured: 'Phim nổi bật',
  'missing-media': 'Thiếu poster, trailer',
};

export const ADMIN_SORT_LABELS: Record<AdminMovieSort, string> = {
  created: 'Mới thêm',
  '-releaseDate': 'Mới khởi chiếu',
  title: 'Tên A–Z',
  featured: 'Thứ tự nổi bật',
};

export {
  ADMIN_MOVIE_CONDITIONS,
  ADMIN_MOVIE_SORTS,
  FEATURED_RANK_MAX,
  movieInputSchema,
  type MovieInput,
} from '@skycinema/contracts';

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

export { genreNameSchema } from '@skycinema/contracts';
