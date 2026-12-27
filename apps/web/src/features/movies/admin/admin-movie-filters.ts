import type { AdminMovieCondition, AdminMovieSort } from '@skycinema/contracts';
import { ID_PATTERN, pickAllowed } from '../movie-filters';
import type { MovieStatus } from '../types';
import {
  ADMIN_MOVIE_CONDITIONS,
  ADMIN_MOVIE_SORTS,
  MOVIE_STATUSES,
} from './movie-schema';

export const ADMIN_PAGE_SIZE = 10;

export type AdminMovieFilters = {
  q: string;
  genreId: string | null;
  status: MovieStatus | null;
  condition: AdminMovieCondition | null;
  sort: AdminMovieSort;
  page: number;
};

const MAX_QUERY_LENGTH = 100;

export function parseAdminMovieFilters(
  params: URLSearchParams,
): AdminMovieFilters {
  const genreId = params.get('genre');
  const page = Number(params.get('page'));
  return {
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
    genreId: genreId && ID_PATTERN.test(genreId) ? genreId : null,
    status: pickAllowed(params.get('status'), MOVIE_STATUSES),
    condition: pickAllowed(params.get('condition'), ADMIN_MOVIE_CONDITIONS),
    sort: pickAllowed(params.get('sort'), ADMIN_MOVIE_SORTS) ?? 'created',
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

export function applyAdminMovieChanges(
  current: URLSearchParams,
  changes: Partial<AdminMovieFilters>,
) {
  const merged = { ...parseAdminMovieFilters(current), ...changes };
  if (!('page' in changes)) merged.page = 1;
  const next = new URLSearchParams(current);
  const values: Record<string, string | null> = {
    q: merged.q || null,
    genre: merged.genreId,
    status: merged.status,
    condition: merged.condition,
    sort: merged.sort === 'created' ? null : merged.sort,
    page: merged.page > 1 ? String(merged.page) : null,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
}
