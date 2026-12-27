import type { MovieListParams } from '../api/movies-api';
import type { ShowtimeListParams } from '../api/showtimes-api';

export const movieKeys = {
  all: ['movies'] as const,
  list: (params: MovieListParams) =>
    [...movieKeys.all, 'list', params] as const,
  featured: () => [...movieKeys.all, 'featured'] as const,
  genres: () => [...movieKeys.all, 'genres'] as const,
  detail: (movieId: string) => [...movieKeys.all, 'detail', movieId] as const,
  related: (movieId: string) => [...movieKeys.all, 'related', movieId] as const,
  suggestions: (q: string) => [...movieKeys.all, 'suggestions', q] as const,
};

export const showtimeKeys = {
  all: ['showtimes'] as const,
  list: (params: ShowtimeListParams) =>
    [...showtimeKeys.all, 'list', params] as const,
  dates: () => [...showtimeKeys.all, 'dates'] as const,
  movies: () => [...showtimeKeys.all, 'movies'] as const,
  next: (movieId: string) => [...showtimeKeys.all, 'next', movieId] as const,
};

export const cinemaKeys = {
  all: ['cinemas'] as const,
};
