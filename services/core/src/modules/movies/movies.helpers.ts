import type {
  AdminMovieSort,
  MovieListQuery,
  MovieSort,
} from '@skycinema/contracts';

export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';
export const TODAY_VN = `(now() AT TIME ZONE '${VN_TIME_ZONE}')::date`;

export const ORDER_BY: Record<MovieSort, string> = {
  featured: 'm.featured_rank ASC NULLS LAST, m.release_date DESC, m.title ASC',
  releaseDate: 'm.release_date ASC, m.title ASC',
  '-releaseDate': 'm.release_date DESC, m.title ASC',
  title: 'm.title ASC',
  duration: 'm.duration_minutes ASC, m.title ASC',
  nextShowtime: 'm.release_date DESC, m.title ASC',
};

export const ADMIN_ORDER_BY: Record<AdminMovieSort, string> = {
  created: 'm.created_at DESC',
  '-releaseDate': ORDER_BY['-releaseDate'],
  title: ORDER_BY.title,
  featured: ORDER_BY.featured,
};

export function resolveSort(
  query: Pick<MovieListQuery, 'sort' | 'releaseState'>,
) {
  return (
    query.sort ??
    (query.releaseState === 'coming-soon' ? 'releaseDate' : 'featured')
  );
}

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export class MovieError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'MovieError';
  }
}
