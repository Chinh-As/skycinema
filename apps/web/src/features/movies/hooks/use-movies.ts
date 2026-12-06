import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DemoState } from '../../../hooks/use-demo-state';
import { moviesApi, type MovieListParams } from '../api/movies-api';
import type { MovieListItem, Paginated } from '../types';
import { movieKeys } from './query-keys';

function demoListResponse(
  state: DemoState,
  params: MovieListParams,
): Promise<Paginated<MovieListItem>> {
  if (state === 'loading') return new Promise(() => undefined);
  if (state === 'error') {
    return Promise.reject(new Error('Lỗi mô phỏng (?_state=error)'));
  }
  return Promise.resolve({
    items: [],
    total: 0,
    page: 1,
    pageSize: params.pageSize ?? 8,
  });
}

export function useMovieList(
  params: MovieListParams,
  { demoState = null }: { demoState?: DemoState | null } = {},
) {
  return useQuery({
    queryKey: demoState
      ? [...movieKeys.list(params), { demo: demoState }]
      : movieKeys.list(params),
    queryFn: () =>
      demoState ? demoListResponse(demoState, params) : moviesApi.list(params),
    placeholderData: demoState ? undefined : keepPreviousData,
    retry: demoState ? false : undefined,
  });
}

export function useFeaturedMovies() {
  return useQuery({
    queryKey: movieKeys.featured(),
    queryFn: moviesApi.featured,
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
