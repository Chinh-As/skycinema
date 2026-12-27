import {
  adminGenreListResponseSchema,
  adminGenreResponseSchema,
  adminMovieListResponseSchema,
  adminMovieResponseSchema,
  type AdminMovieCondition,
  type AdminMovieDto,
  type AdminMovieSort,
  type MovieInput,
  type MovieUpdate,
} from '@skycinema/contracts';
import { ApiError, apiRequest } from '../../../lib/api';
import type { Genre, Movie, MovieStatus, Paginated } from '../types';

export type AdminMovie = Movie & {
  genres: Genre[];
  showtimeCount: number;
  upcomingShowtimeCount?: number;
  upcomingBookingCount?: number;
};

export type AdminGenre = Genre & { movieCount: number };

export type AdminMovieListParams = {
  q: string;
  genreId: string | null;
  status: MovieStatus | null;
  condition?: AdminMovieCondition | null;
  sort?: AdminMovieSort;
  page: number;
  pageSize: number;
};

export type AdminErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'MOVIE_HAS_SHOWTIMES'
  | 'RELEASE_AFTER_SHOWTIME'
  | 'GENRE_EXISTS'
  | 'GENRE_IN_USE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'UNKNOWN';

export class AdminApiError extends Error {
  constructor(
    readonly code: AdminErrorCode,
    message: string,
    readonly details?: Record<string, number | string>,
  ) {
    super(message);
    this.name = 'AdminApiError';
  }
}

const KNOWN_CODES: Record<string, AdminErrorCode> = {
  MOVIE_NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  MOVIE_HAS_SHOWTIMES: 'MOVIE_HAS_SHOWTIMES',
  RELEASE_AFTER_SHOWTIME: 'RELEASE_AFTER_SHOWTIME',
  GENRE_EXISTS: 'GENRE_EXISTS',
  GENRE_IN_USE: 'GENRE_IN_USE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
};

function toAdminError(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  const code =
    error.code === 'GENRE_NOT_FOUND'
      ? error.status === 404
        ? 'NOT_FOUND'
        : 'VALIDATION_ERROR'
      : (KNOWN_CODES[error.code] ?? 'UNKNOWN');
  const details =
    error.details && typeof error.details === 'object'
      ? (error.details as Record<string, number | string>)
      : undefined;
  return new AdminApiError(code, error.message, details);
}

export function adminErrorDescription(error: unknown, fallback: string) {
  if (error instanceof AdminApiError && error.code === 'UNAUTHORIZED') {
    return 'Bạn cần đăng nhập bằng tài khoản quản trị để dùng trang này.';
  }
  if (error instanceof AdminApiError && error.code === 'FORBIDDEN') {
    return 'Tài khoản này không có quyền quản trị phim.';
  }
  return fallback;
}

function toAdminMovie(movie: AdminMovieDto): AdminMovie {
  return { ...movie, genreIds: movie.genres.map((genre) => genre.id) };
}

export function createAdminMoviesApi(accessToken: string | null) {
  async function request(path: string, method = 'GET', body?: object) {
    if (!accessToken) {
      throw new AdminApiError(
        'UNAUTHORIZED',
        'Vui lòng đăng nhập bằng tài khoản quản trị',
      );
    }
    try {
      return await apiRequest('/admin' + path, {
        method,
        accessToken,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw toAdminError(error);
    }
  }

  const movies = {
    async list(params: AdminMovieListParams): Promise<Paginated<AdminMovie>> {
      const search = new URLSearchParams({
        page: String(params.page),
        pageSize: String(params.pageSize),
      });
      if (params.q.trim()) search.set('q', params.q.trim());
      if (params.genreId) search.set('genreId', params.genreId);
      if (params.status) search.set('status', params.status);
      if (params.condition) search.set('condition', params.condition);
      if (params.sort && params.sort !== 'created') {
        search.set('sort', params.sort);
      }
      const { data, pagination } = adminMovieListResponseSchema.parse(
        await request('/movies?' + search),
      );
      return {
        items: data.map(toAdminMovie),
        total: pagination.total,
        page: pagination.page,
        pageSize: pagination.pageSize,
      };
    },
    async get(movieId: string) {
      const { data } = adminMovieResponseSchema.parse(
        await request(`/movies/${movieId}`),
      );
      return toAdminMovie(data);
    },
    async create(input: MovieInput) {
      const { data } = adminMovieResponseSchema.parse(
        await request('/movies', 'POST', input),
      );
      return toAdminMovie(data);
    },
    async update(movieId: string, input: MovieUpdate) {
      const { data } = adminMovieResponseSchema.parse(
        await request(`/movies/${movieId}`, 'PATCH', input),
      );
      return toAdminMovie(data);
    },
    async remove(movieId: string) {
      await request(`/movies/${movieId}`, 'DELETE');
    },
  };

  const genres = {
    async list(): Promise<AdminGenre[]> {
      return adminGenreListResponseSchema.parse(await request('/genres')).data;
    },
    async create(name: string): Promise<AdminGenre> {
      return adminGenreResponseSchema.parse(
        await request('/genres', 'POST', { name }),
      ).data;
    },
    async rename(genreId: string, name: string): Promise<AdminGenre> {
      return adminGenreResponseSchema.parse(
        await request(`/genres/${genreId}`, 'PATCH', { name }),
      ).data;
    },
    async remove(genreId: string) {
      await request(`/genres/${genreId}`, 'DELETE');
    },
  };

  return { movies, genres };
}
