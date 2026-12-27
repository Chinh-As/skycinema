import { queryOptions } from '@tanstack/react-query';
import { moviesApi, type MovieListParams } from './api/movies-api';
import { showtimesApi, type ShowtimeListParams } from './api/showtimes-api';
import { cinemaKeys, movieKeys, showtimeKeys } from './hooks/query-keys';
import {
  CLEARED_SHOWTIME_FILTERS,
  usesShowtimeFilters,
  type MovieFilters,
} from './movie-filters';
import type { ReleaseState } from './types';

const SHOWTIME_FILTER_STALE_TIME_MS = 60_000;

export const MOVIES_PAGE_SIZE = 8;

export function movieListParams(
  filters: MovieFilters,
  pageSize = MOVIES_PAGE_SIZE,
): MovieListParams {
  const bySchedule = usesShowtimeFilters(filters);
  return {
    ...filters,
    ...(!bySchedule && CLEARED_SHOWTIME_FILTERS),
    sort: filters.sort ?? (bySchedule ? 'nextShowtime' : null),
    pageSize,
  };
}

export function movieCountParams(
  filters: MovieFilters,
  releaseState: ReleaseState,
): MovieListParams {
  return movieListParams({ ...filters, releaseState, sort: null, page: 1 }, 1);
}

export const movieQueries = {
  list: (params: MovieListParams) =>
    queryOptions({
      queryKey: movieKeys.list(params),
      queryFn: () => moviesApi.list(params),
    }),
  featured: () =>
    queryOptions({
      queryKey: movieKeys.featured(),
      queryFn: () => moviesApi.featured(),
    }),
  genres: () =>
    queryOptions({
      queryKey: movieKeys.genres(),
      queryFn: () => moviesApi.genres(),
      staleTime: SHOWTIME_FILTER_STALE_TIME_MS,
    }),
  detail: (movieId: string) =>
    queryOptions({
      queryKey: movieKeys.detail(movieId),
      queryFn: ({ signal }) => moviesApi.get(movieId, { signal }),
      networkMode: 'always',
    }),
};

export const showtimeQueries = {
  list: (params: ShowtimeListParams) =>
    queryOptions({
      queryKey: showtimeKeys.list(params),
      queryFn: () => showtimesApi.list(params),
    }),
  dates: () =>
    queryOptions({
      queryKey: showtimeKeys.dates(),
      queryFn: () => showtimesApi.listDates(),
      staleTime: SHOWTIME_FILTER_STALE_TIME_MS,
    }),
  movies: () =>
    queryOptions({
      queryKey: showtimeKeys.movies(),
      queryFn: () => showtimesApi.listMovies(),
      staleTime: SHOWTIME_FILTER_STALE_TIME_MS,
    }),
  cinemas: () =>
    queryOptions({
      queryKey: cinemaKeys.all,
      queryFn: () => showtimesApi.listCinemas(),
      staleTime: SHOWTIME_FILTER_STALE_TIME_MS,
    }),
};
