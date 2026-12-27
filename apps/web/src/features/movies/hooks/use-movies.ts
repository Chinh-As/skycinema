import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DemoState } from '../../../hooks/use-demo-state';
import { demoResponse } from '../../../lib/demo-response';
import { moviesApi, type MovieListParams } from '../api/movies-api';
import { movieQueries } from '../queries';
import type { MovieDetail } from '../types';
import { movieKeys } from './query-keys';

type DemoOption = { demoState?: DemoState | null };
type EnabledOption = { enabled?: boolean };

export function useMovieList(
  params: MovieListParams,
  { demoState = null, enabled = true }: DemoOption & EnabledOption = {},
) {
  return useQuery({
    enabled,
    queryKey: demoState
      ? [...movieKeys.list(params), { demo: demoState }]
      : movieKeys.list(params),
    queryFn: () =>
      demoState
        ? demoResponse(demoState, {
            items: [],
            total: 0,
            page: 1,
            pageSize: params.pageSize ?? 8,
          })
        : moviesApi.list(params),
    placeholderData: demoState ? undefined : keepPreviousData,
    retry: demoState ? false : undefined,
  });
}

export function useFeaturedMovies({ demoState = null }: DemoOption = {}) {
  return useQuery({
    queryKey: demoState
      ? [...movieKeys.featured(), { demo: demoState }]
      : movieKeys.featured(),
    queryFn: () =>
      demoState
        ? demoResponse<MovieDetail[]>(demoState, [])
        : moviesApi.featured(),
    retry: demoState ? false : undefined,
  });
}

export function useGenres() {
  return useQuery(movieQueries.genres());
}

export function useRelatedMovies(movieId: string) {
  return useQuery({
    queryKey: movieKeys.related(movieId),
    queryFn: () => moviesApi.related(movieId),
    retry: false,
  });
}

export function useMovieSuggestions(q: string) {
  return useQuery({
    queryKey: movieKeys.suggestions(q),
    queryFn: () => moviesApi.suggest(q),
    enabled: q.length > 0,
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
  });
}
