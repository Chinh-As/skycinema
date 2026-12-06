import type { MovieListParams } from '../api/movies-api';
import type { ShowtimeListParams } from '../api/showtimes-api';

export const movieKeys = {
  all: ['movies'] as const,
  list: (params: MovieListParams) =>
    [...movieKeys.all, 'list', params] as const,
  featured: () => [...movieKeys.all, 'featured'] as const,
};

export const showtimeKeys = {
  all: ['showtimes'] as const,
  list: (params: ShowtimeListParams) =>
    [...showtimeKeys.all, 'list', params] as const,
};

export const cinemaKeys = {
  all: ['cinemas'] as const,
};
