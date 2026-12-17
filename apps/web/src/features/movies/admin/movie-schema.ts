import { z } from 'zod';
import { movieInputSchema } from '@skycinema/contracts';

export const MOVIE_STATUSES = ['active', 'draft', 'inactive'] as const;

export const MOVIE_STATUS_LABELS: Record<
  (typeof MOVIE_STATUSES)[number],
  string
> = {
  active: 'Đang hoạt động',
  draft: 'Nháp',
  inactive: 'Ngừng hoạt động',
};

export {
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
