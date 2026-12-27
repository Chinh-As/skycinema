import {
  movieItemsResponseSchema,
  movieListResponseSchema,
  movieResponseSchema,
  type MovieDto,
} from '@skycinema/contracts';
import { z } from 'zod';
import { ApiError, apiGet } from '../../../lib/api';
import type { TimeSlot } from '../movie-filters';
import type {
  MovieDetail,
  MovieListItem,
  Paginated,
  ReleaseState,
  ShowtimeFormat,
} from '../types';

export type MovieListParams = {
  releaseState: ReleaseState;
  q?: string;
  cinemaId?: string | null;
  date?: string | null;
  format?: ShowtimeFormat | null;
  timeSlot?: TimeSlot | null;
  page?: number;
  pageSize?: number;
};

const uuid = z.uuid();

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
  if (params.cinemaId && !uuid.safeParse(params.cinemaId).success) {
    return { items: [], total: 0, page, pageSize };
  }
  const { data, pagination } = movieListResponseSchema.parse(
    await apiGet(
      '/movies?' +
        toSearch({
          releaseState: params.releaseState,
          q: params.q?.trim(),
          cinemaId: params.cinemaId,
          date: params.date,
          format: params.format,
          timeSlot: params.timeSlot,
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

export const moviesApi = { list, featured, suggest, get };
