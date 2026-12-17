import { mockResponse } from '../../../lib/mock-response';
import { normalizeSearchText } from '../../../lib/text';
import { DEMO_TODAY } from '../../../mocks/demo-clock';
import { GENRES } from '../../../mocks/genres';
import { MOVIES } from '../../../mocks/movies';
import { showtimesApi } from './showtimes-api';
import type { TimeSlot } from '../movie-filters';
import type {
  Movie,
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

const MAX_PAGE_SIZE = 100;
const SUGGESTION_LIMIT = 6;

function toListItem(movie: Movie): MovieListItem {
  return {
    ...movie,
    releaseState:
      movie.releaseDate <= DEMO_TODAY ? 'now-showing' : 'coming-soon',
  };
}

function publicMovies() {
  return MOVIES.filter((movie) => movie.status === 'active').map(toListItem);
}

function matchesText(movie: Movie, term: string) {
  return [movie.title, movie.originalTitle ?? ''].some((value) =>
    normalizeSearchText(value).includes(term),
  );
}

async function list(
  params: MovieListParams,
): Promise<Paginated<MovieListItem>> {
  const showingIds =
    params.cinemaId || params.date || params.format || params.timeSlot
      ? new Set((await showtimesApi.list(params)).map((s) => s.movieId))
      : null;
  return mockResponse(() => {
    const size = Math.min(Math.max(params.pageSize ?? 8, 1), MAX_PAGE_SIZE);
    const term = normalizeSearchText(params.q ?? '');
    const matches = publicMovies().filter(
      (movie) =>
        movie.releaseState === params.releaseState &&
        (!term || matchesText(movie, term)) &&
        (!showingIds || showingIds.has(movie.id)),
    );
    if (params.releaseState === 'coming-soon') {
      matches.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
    }

    const pageCount = Math.max(Math.ceil(matches.length / size), 1);
    const page = Math.min(Math.max(params.page ?? 1, 1), pageCount);
    const start = (page - 1) * size;
    return {
      items: matches.slice(start, start + size),
      total: matches.length,
      page,
      pageSize: size,
    };
  });
}

function featured(): Promise<MovieListItem[]> {
  return mockResponse(() =>
    publicMovies()
      .filter((movie) => movie.featuredRank !== null)
      .sort((a, b) => (a.featuredRank ?? 0) - (b.featuredRank ?? 0)),
  );
}

function suggest(q: string): Promise<MovieListItem[]> {
  return mockResponse(() => {
    const term = normalizeSearchText(q);
    if (!term) return [];
    const rank = (movie: Movie) =>
      normalizeSearchText(movie.title).startsWith(term) ? 0 : 1;
    return publicMovies()
      .filter((movie) => matchesText(movie, term))
      .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, 'vi'))
      .slice(0, SUGGESTION_LIMIT);
  }, 120);
}

function get(movieId: string): Promise<MovieDetail | null> {
  return mockResponse(() => {
    const movie = publicMovies().find((item) => item.id === movieId);
    if (!movie) return null;
    return {
      ...movie,
      genres: GENRES.filter((genre) => movie.genreIds.includes(genre.id)),
    };
  });
}

export const moviesApi = { list, featured, suggest, get };
