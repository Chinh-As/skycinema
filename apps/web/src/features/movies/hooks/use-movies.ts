import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DemoState } from '../../../hooks/use-demo-state';
import { demoResponse } from '../../../lib/demo-response';
import { moviesApi, type MovieListParams } from '../api/movies-api';
import type { MovieDetail } from '../types';
import { movieKeys } from './query-keys';

type DemoOption = { demoState?: DemoState | null };

export function useMovieList(
  params: MovieListParams,
  { demoState = null }: DemoOption = {},
) {
  return useQuery({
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

export function useMovie(
  movieId: string,
  { demoState = null }: DemoOption = {},
) {
  return useQuery({
    queryKey: demoState
      ? [...movieKeys.detail(movieId), { demo: demoState }]
      : movieKeys.detail(movieId),
    queryFn: () =>
      demoState ? demoResponse(demoState, null) : moviesApi.get(movieId),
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

export function useMovieSuggestions(q: string) {
  return useQuery({
    queryKey: movieKeys.suggestions(q),
    queryFn: () => moviesApi.suggest(q),
    enabled: q.length > 0,
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
  });
}
