import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { DemoState } from '../../../hooks/use-demo-state';
import { demoResponse } from '../../../lib/demo-response';
import { movieKeys, showtimeKeys } from '../hooks/query-keys';
import type { MovieStatus } from '../types';
import {
  adminGenresApi,
  adminMoviesApi,
  type AdminMovieListParams,
} from './admin-movies-api';
import type { MovieInput } from './movie-schema';

export const adminKeys = {
  all: ['admin'] as const,
  movies: (params: AdminMovieListParams) =>
    [...adminKeys.all, 'movies', params] as const,
  genres: () => [...adminKeys.all, 'genres'] as const,
};

export function useAdminMovies(
  params: AdminMovieListParams,
  demoState: DemoState | null = null,
) {
  return useQuery({
    queryKey: demoState
      ? [...adminKeys.movies(params), { demo: demoState }]
      : adminKeys.movies(params),
    queryFn: () =>
      demoState
        ? demoResponse(demoState, {
            items: [],
            total: 0,
            page: 1,
            pageSize: params.pageSize,
          })
        : adminMoviesApi.list(params),
    placeholderData: demoState ? undefined : keepPreviousData,
    retry: demoState ? false : undefined,
  });
}

export function useAdminGenres() {
  return useQuery({
    queryKey: adminKeys.genres(),
    queryFn: adminGenresApi.list,
  });
}

function useInvalidateCatalog() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: adminKeys.all }),
      client.invalidateQueries({ queryKey: movieKeys.all }),
      client.invalidateQueries({ queryKey: showtimeKeys.all }),
    ]);
}

export const SAVE_MOVIE_KEY = [...adminKeys.all, 'save-movie'] as const;

export function useSaveMovie() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationKey: SAVE_MOVIE_KEY,
    mutationFn: ({ id, input }: { id: string | null; input: MovieInput }) =>
      id ? adminMoviesApi.update(id, input) : adminMoviesApi.create(input),
    onSuccess: invalidate,
  });
}

export function useSetMovieStatus() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: MovieStatus }) =>
      adminMoviesApi.setStatus(id, status),
    onSuccess: invalidate,
  });
}

export function useDeleteMovie() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (id: string) => adminMoviesApi.remove(id),
    onSuccess: invalidate,
  });
}

export function useGenreMutations() {
  const invalidate = useInvalidateCatalog();
  const options = { onSuccess: invalidate };
  return {
    create: useMutation({
      mutationFn: (name: string) => adminGenresApi.create(name),
      ...options,
    }),
    rename: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) =>
        adminGenresApi.rename(id, name),
      ...options,
    }),
    remove: useMutation({
      mutationFn: (id: string) => adminGenresApi.remove(id),
      ...options,
    }),
  };
}
