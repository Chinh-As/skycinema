import { mockResponse } from '../../../lib/mock-response';
import { normalizeSearchText } from '../../../lib/text';
import { GENRES } from '../../../mocks/genres';
import { MOVIES } from '../../../mocks/movies';
import { SHOWTIMES } from '../../../mocks/showtimes';
import type { Genre, Movie, MovieStatus, Paginated } from '../types';
import {
  genreNameSchema,
  movieInputSchema,
  type MovieInput,
} from './movie-schema';

export type AdminMovie = Movie & { genres: Genre[]; showtimeCount: number };

export type AdminGenre = Genre & { movieCount: number };

export type AdminMovieListParams = {
  q: string;
  genreId: string | null;
  status: MovieStatus | null;
  page: number;
  pageSize: number;
};

export type AdminErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'MOVIE_HAS_SHOWTIMES'
  | 'GENRE_EXISTS'
  | 'GENRE_IN_USE';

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

const MAX_PAGE_SIZE = 100;

function showtimeCount(movieId: string) {
  return SHOWTIMES.filter((showtime) => showtime.movieId === movieId).length;
}

function toAdminMovie(movie: Movie): AdminMovie {
  return {
    ...movie,
    genres: GENRES.filter((genre) => movie.genreIds.includes(genre.id)),
    showtimeCount: showtimeCount(movie.id),
  };
}

function findMovieIndex(movieId: string) {
  const index = MOVIES.findIndex((movie) => movie.id === movieId);
  if (index === -1) {
    throw new AdminApiError('NOT_FOUND', 'Không tìm thấy phim');
  }
  return index;
}

function validateMovie(input: unknown): MovieInput {
  const parsed = movieInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new AdminApiError('VALIDATION_ERROR', 'Dữ liệu phim không hợp lệ');
  }
  const unknownGenre = parsed.data.genreIds.find(
    (genreId) => !GENRES.some((genre) => genre.id === genreId),
  );
  if (unknownGenre) {
    throw new AdminApiError('VALIDATION_ERROR', 'Thể loại không tồn tại');
  }
  return parsed.data;
}

function nextId(prefix: string, ids: string[]) {
  const max = ids.reduce((highest, id) => {
    const value = Number(id.slice(prefix.length));
    return Number.isFinite(value) ? Math.max(highest, value) : highest;
  }, 0);
  return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

function list(params: AdminMovieListParams): Promise<Paginated<AdminMovie>> {
  return mockResponse(() => {
    const size = Math.min(Math.max(params.pageSize, 1), MAX_PAGE_SIZE);
    const term = normalizeSearchText(params.q);
    const matches = MOVIES.filter(
      (movie) =>
        (!term ||
          normalizeSearchText(movie.title).includes(term) ||
          normalizeSearchText(movie.originalTitle ?? '').includes(term)) &&
        (!params.genreId || movie.genreIds.includes(params.genreId)) &&
        (!params.status || movie.status === params.status),
    );
    const pageCount = Math.max(Math.ceil(matches.length / size), 1);
    const page = Math.min(Math.max(params.page, 1), pageCount);
    const start = (page - 1) * size;
    return {
      items: matches.slice(start, start + size).map(toAdminMovie),
      total: matches.length,
      page,
      pageSize: size,
    };
  });
}

function create(input: MovieInput): Promise<AdminMovie> {
  return mockResponse(() => {
    const data = validateMovie(input);
    const movie: Movie = {
      ...data,
      id: nextId(
        'demo-movie-',
        MOVIES.map((item) => item.id),
      ),
    };
    MOVIES.unshift(movie);
    return toAdminMovie(movie);
  });
}

function update(movieId: string, input: MovieInput): Promise<AdminMovie> {
  return mockResponse(() => {
    const index = findMovieIndex(movieId);
    const movie: Movie = { ...MOVIES[index], ...validateMovie(input) };
    MOVIES[index] = movie;
    return toAdminMovie(movie);
  });
}

function setStatus(movieId: string, status: MovieStatus): Promise<AdminMovie> {
  return mockResponse(() => {
    const index = findMovieIndex(movieId);
    const movie: Movie = { ...MOVIES[index], status };
    MOVIES[index] = movie;
    return toAdminMovie(movie);
  });
}

function remove(movieId: string): Promise<void> {
  return mockResponse(() => {
    const index = findMovieIndex(movieId);
    const count = showtimeCount(movieId);
    if (count > 0) {
      throw new AdminApiError(
        'MOVIE_HAS_SHOWTIMES',
        'Phim đã có suất chiếu nên không xóa được',
        { showtimeCount: count },
      );
    }
    MOVIES.splice(index, 1);
  });
}

function slugify(name: string) {
  return normalizeSearchText(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function assertGenreName(name: string, exceptId?: string) {
  const parsed = genreNameSchema.safeParse(name);
  if (!parsed.success) {
    throw new AdminApiError('VALIDATION_ERROR', 'Tên thể loại không hợp lệ');
  }
  const slug = slugify(parsed.data);
  if (GENRES.some((genre) => genre.slug === slug && genre.id !== exceptId)) {
    throw new AdminApiError('GENRE_EXISTS', 'Thể loại này đã có');
  }
  return { name: parsed.data, slug };
}

function movieCount(genreId: string) {
  return MOVIES.filter((movie) => movie.genreIds.includes(genreId)).length;
}

function listGenres(): Promise<AdminGenre[]> {
  return mockResponse(() =>
    GENRES.map((genre) => ({ ...genre, movieCount: movieCount(genre.id) })),
  );
}

function createGenre(name: string): Promise<AdminGenre> {
  return mockResponse(() => {
    const genre: Genre = {
      id: nextId(
        'demo-genre-',
        GENRES.map((item) => item.id),
      ),
      ...assertGenreName(name),
    };
    GENRES.push(genre);
    return { ...genre, movieCount: 0 };
  });
}

function renameGenre(genreId: string, name: string): Promise<AdminGenre> {
  return mockResponse(() => {
    const index = GENRES.findIndex((genre) => genre.id === genreId);
    if (index === -1) {
      throw new AdminApiError('NOT_FOUND', 'Không tìm thấy thể loại');
    }
    const genre: Genre = {
      ...GENRES[index],
      ...assertGenreName(name, genreId),
    };
    GENRES[index] = genre;
    return { ...genre, movieCount: movieCount(genreId) };
  });
}

function removeGenre(genreId: string): Promise<void> {
  return mockResponse(() => {
    const index = GENRES.findIndex((genre) => genre.id === genreId);
    if (index === -1) {
      throw new AdminApiError('NOT_FOUND', 'Không tìm thấy thể loại');
    }
    const count = movieCount(genreId);
    if (count > 0) {
      throw new AdminApiError(
        'GENRE_IN_USE',
        `Thể loại đang có ${count} phim nên không xóa được`,
        { movieCount: count },
      );
    }
    GENRES.splice(index, 1);
  });
}

export const adminMoviesApi = { list, create, update, setStatus, remove };

export const adminGenresApi = {
  list: listGenres,
  create: createGenre,
  rename: renameGenre,
  remove: removeGenre,
};
