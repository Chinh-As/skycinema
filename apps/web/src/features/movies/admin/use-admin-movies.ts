import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import type { MovieUpdate } from '@skycinema/contracts';
import { useAuth } from '../../auth/auth-context';
import type { DemoState } from '../../../hooks/use-demo-state';
import { demoResponse } from '../../../lib/demo-response';
import { normalizeSearchText } from '../../../lib/text';
import { movieKeys, showtimeKeys } from '../hooks/query-keys';
import type { MovieStatus } from '../types';
import {
  createAdminMoviesApi,
  type AdminMovieListParams,
} from './admin-movies-api';
import type { MovieInput } from './movie-schema';

export const adminKeys = {
  all: ['admin'] as const,
  movies: (params: AdminMovieListParams) =>
    [...adminKeys.all, 'movies', params] as const,
  movie: (id: string | null) => [...adminKeys.all, 'movie', id] as const,
  sameTitle: (title: string) =>
    [...adminKeys.all, 'same-title', title] as const,
  genres: () => [...adminKeys.all, 'genres'] as const,
};

function useAdminApi() {
  const { accessToken } = useAuth();
  const api = useMemo(() => createAdminMoviesApi(accessToken), [accessToken]);
  return { api, session: accessToken ? 'signed-in' : 'anonymous' };
}

export function useAdminMovies(
  params: AdminMovieListParams,
  demoState: DemoState | null = null,
) {
  const { api, session } = useAdminApi();
  return useQuery({
    queryKey: demoState
      ? [...adminKeys.movies(params), { demo: demoState }]
      : [...adminKeys.movies(params), session],
    queryFn: () =>
      demoState
        ? demoResponse(demoState, {
            items: [],
            total: 0,
            page: 1,
            pageSize: params.pageSize,
          })
        : api.movies.list(params),
    placeholderData: demoState ? undefined : keepPreviousData,
    retry: demoState ? false : undefined,
  });
}

export function useAdminMovie(id: string | null) {
  const { api, session } = useAdminApi();
  return useQuery({
    queryKey: [...adminKeys.movie(id), session],
    queryFn: () => api.movies.get(id!),
    enabled: id !== null,
    staleTime: 0,
    gcTime: 0,
  });
}

const SAME_TITLE_LOOKUP = { genreId: null, status: null, page: 1 } as const;

export function useSameTitleMovie(title: string, movieId: string | null) {
  const { api, session } = useAdminApi();
  const wanted = normalizeSearchText(title);
  const query = useQuery({
    queryKey: [...adminKeys.sameTitle(wanted), session],
    queryFn: () =>
      api.movies.list({
        ...SAME_TITLE_LOOKUP,
        q: title.trim().slice(0, 100),
        pageSize: 100,
      }),
    enabled: wanted !== '',
  });
  if (!wanted) return undefined;
  return query.data?.items.find(
    (movie) =>
      movie.id !== movieId &&
      [movie.title, movie.originalTitle].some(
        (name) => name && normalizeSearchText(name) === wanted,
      ),
  );
}

export function useAdminGenres() {
  const { api, session } = useAdminApi();
  return useQuery({
    queryKey: [...adminKeys.genres(), session],
    queryFn: api.genres.list,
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
  const { api } = useAdminApi();
  return useMutation({
    mutationKey: SAVE_MOVIE_KEY,
    mutationFn: ({ id, input }: { id: string | null; input: MovieInput }) =>
      id ? api.movies.update(id, input) : api.movies.create(input),
    onSuccess: invalidate,
  });
}

export function useSetMovieStatus() {
  const invalidate = useInvalidateCatalog();
  const { api } = useAdminApi();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: MovieStatus }) =>
      api.movies.update(id, { status }),
    onSuccess: invalidate,
  });
}

export function useQuickEditMovie(id: string) {
  const invalidate = useInvalidateCatalog();
  const { api } = useAdminApi();
  return useMutation({
    scope: { id: `quick-edit-${id}` },
    mutationFn: (
      changes: Partial<Pick<MovieUpdate, 'ageRating' | 'featuredRank'>>,
    ) => api.movies.update(id, changes),
    onSuccess: invalidate,
  });
}

export function useDeleteMovie() {
  const invalidate = useInvalidateCatalog();
  const { api } = useAdminApi();
  return useMutation({
    mutationFn: (id: string) => api.movies.remove(id),
    onSuccess: invalidate,
  });
}

export function useGenreMutations() {
  const invalidate = useInvalidateCatalog();
  const { api } = useAdminApi();
  const options = { onSuccess: invalidate };
  return {
    create: useMutation({
      mutationFn: (name: string) => api.genres.create(name),
      ...options,
    }),
    rename: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) =>
        api.genres.rename(id, name),
      ...options,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api.genres.remove(id),
      ...options,
    }),
  };
}
