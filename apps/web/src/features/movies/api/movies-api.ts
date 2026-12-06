import { mockResponse } from '../../../lib/mock-response';
import { DEMO_TODAY } from '../../../mocks/demo-clock';
import { MOVIES } from '../../../mocks/movies';
import type { Movie, MovieListItem, Paginated, ReleaseState } from '../types';

export type MovieListParams = {
  releaseState: ReleaseState;
  page?: number;
  pageSize?: number;
};

const MAX_PAGE_SIZE = 100;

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

function list({
  releaseState,
  page = 1,
  pageSize = 8,
}: MovieListParams): Promise<Paginated<MovieListItem>> {
  return mockResponse(() => {
    const size = Math.min(Math.max(pageSize, 1), MAX_PAGE_SIZE);
    const matches = publicMovies().filter(
      (movie) => movie.releaseState === releaseState,
    );
    if (releaseState === 'coming-soon') {
      matches.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
    }
    const start = (Math.max(page, 1) - 1) * size;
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

export const moviesApi = { list, featured };
