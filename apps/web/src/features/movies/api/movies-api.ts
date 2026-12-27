import {
  genreListResponseSchema,
  movieItemsResponseSchema,
  movieListResponseSchema,
  movieResponseSchema,
  type MovieDto,
} from '@skycinema/contracts';
import { z } from 'zod';
import { ApiError, apiGet } from '../../../lib/api';
import type { MovieSort, TimeSlot } from '../movie-filters';
import type {
  Genre,
  MovieDetail,
  MovieListItem,
  Paginated,
  ReleaseState,
  ShowtimeFormat,
} from '../types';

export type MovieListParams = {
  releaseState: ReleaseState;
  q?: string;
  genreIds?: readonly string[];
  cinemaId?: string | null;
  date?: string | null;
  format?: ShowtimeFormat | null;
  timeSlot?: TimeSlot | null;
  sort?: MovieSort | 'nextShowtime' | null;
  page?: number;
  pageSize?: number;
};

const uuid = z.uuid();

const API_SORTS = {
  newest: '-releaseDate',
  latest: '-releaseDate',
  title: 'title',
  duration: 'duration',
  nextShowtime: 'nextShowtime',
} as const;

export function toMovieDetail(movie: MovieDto): MovieDetail {
  const { nextShowtime: next } = movie;
  return {
    ...movie,
    genreIds: movie.genres.map((genre) => genre.id),
    nextShowtime: next && {
      id: next.id,
      startsAt: next.startsAtIso,
      cinemaName: next.cinemaName,
    },
  };
}

function toSearch(values: Record<string, string | number | null | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  return search.toString();
}

async function list(params: MovieListParams): Promise<Paginated<MovieDetail>> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 8;
  const { genreIds = [], cinemaId } = params;
  const ids = cinemaId ? [...genreIds, cinemaId] : genreIds;
  if (ids.some((id) => !uuid.safeParse(id).success)) {
    return { items: [], total: 0, page, pageSize };
  }
  const { data, pagination } = movieListResponseSchema.parse(
    await apiGet(
      '/movies?' +
        toSearch({
          releaseState: params.releaseState,
          q: params.q?.trim(),
          genreId: genreIds.join(','),
          cinemaId,
          date: params.date,
          format: params.format,
          timeSlot: params.timeSlot,
          sort: params.sort && API_SORTS[params.sort],
          page,
          pageSize,
        }),
    ),
  );
  return {
    items: data.map(toMovieDetail),
    total: pagination.total,
    page: pagination.page,
    pageSize: pagination.pageSize,
  };
}

async function featured(): Promise<MovieDetail[]> {
  const { data } = movieItemsResponseSchema.parse(
    await apiGet('/movies/featured'),
  );
  return data.map(toMovieDetail);
}

async function suggest(q: string): Promise<MovieListItem[]> {
  const term = q.trim();
  if (!term) return [];
  const { data } = movieItemsResponseSchema.parse(
    await apiGet('/movies/suggestions?' + toSearch({ q: term })),
  );
  return data.map(toMovieDetail);
}

async function related(movieId: string): Promise<MovieDetail[]> {
  const { data } = movieItemsResponseSchema.parse(
    await apiGet(`/movies/${encodeURIComponent(movieId)}/related`),
  );
  return data.map(toMovieDetail);
}

async function genres(): Promise<Genre[]> {
  return genreListResponseSchema.parse(await apiGet('/genres')).data;
}

async function get(
  movieId: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<MovieDetail | null> {
  try {
    const { data } = movieResponseSchema.parse(
      await apiGet(`/movies/${encodeURIComponent(movieId)}`, { signal }),
    );
    return toMovieDetail(data);
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 400)
    ) {
      return null;
    }
    throw error;
  }
}

export const moviesApi = { list, featured, suggest, genres, related, get };
