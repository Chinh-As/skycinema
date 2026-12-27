// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { MovieDto } from '@skycinema/contracts';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { createMemoryRouter, Link, Outlet } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovieDetailFallback } from '../../apps/web/src/features/movies/components/movie-detail-fallback';
import {
  homeLoader,
  movieDetailLoader,
  moviesLoader,
  revalidateOnPathChange,
} from '../../apps/web/src/features/movies/loaders';
import { ToastProvider } from '../../apps/web/src/components/ui/toast';
import MovieDetailPage, {
  ErrorBoundary,
} from '../../apps/web/src/features/movies/pages/movie-detail-page';
import { NavigationProgress } from '../../apps/web/src/layouts/parts/navigation-progress';
import { queryClient } from '../../apps/web/src/lib/query-client';

const DUNE = '00000000-0000-4000-8000-000000000301';
const HEXED = '00000000-0000-4000-8000-000000000302';
const GENRE = '00000000-0000-4000-8000-000000000211';

function movie(id: string, title: string): MovieDto {
  return {
    id,
    title,
    originalTitle: null,
    description: 'Mô tả phim.',
    durationMinutes: 100,
    ageRating: 'T13',
    releaseDate: '2026-12-18',
    releaseState: 'now-showing',
    posterUrl: null,
    backdropUrl: null,
    trailerUrl: null,
    director: null,
    cast: null,
    featuredRank: null,
    status: 'active',
    genres: [{ id: GENRE, name: 'Hành động', slug: 'hanh-dong' }],
  };
}

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

const emptyPage = {
  data: [],
  pagination: { page: 1, pageSize: 100, total: 0 },
};

type MovieReply = (signal: AbortSignal | null | undefined) => Promise<Response>;

let movieReplies: Record<string, MovieReply>;
const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(String(input), 'http://localhost');
  const movieId = /\/movies\/([0-9a-f-]{36})$/.exec(pathname)?.[1];
  if (movieId) return movieReplies[movieId]!(init?.signal);
  if (pathname.endsWith('/movies/featured')) return json({ data: [] });
  return json(emptyPage);
});

function callsTo(part: string) {
  return fetchMock.mock.calls.filter(([url]) => String(url).includes(part));
}

function movieCalls(id: string) {
  return callsTo(`/movies/${id}`).filter(([url]) => String(url).endsWith(id));
}

function hangUntilAborted(signal: AbortSignal | null | undefined) {
  return new Promise<Response>((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason as Error));
  });
}

function renderApp(path = '/') {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        Component: () => (
          <>
            <NavigationProgress />
            <Link to={`/movies/${DUNE}`}>Mở Dune</Link>
            <Link to={`/movies/${HEXED}`}>Mở Hexed</Link>
            <Outlet />
          </>
        ),
        children: [
          { index: true, element: <p>Danh sách</p> },
          {
            path: 'movies/:movieId',
            loader: movieDetailLoader,
            shouldRevalidate: revalidateOnPathChange,
            HydrateFallback: MovieDetailFallback,
            Component: MovieDetailPage,
            ErrorBoundary,
          },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  queryClient.clear();
  movieReplies = {
    [DUNE]: () => json({ data: movie(DUNE, 'Dune') }),
    [HEXED]: () => json({ data: movie(HEXED, 'Hexed') }),
  };
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  cleanup();
  fetchMock.mockClear();
  vi.unstubAllGlobals();
});

describe('movie detail loader', () => {
  it('shows the skeleton on first load, then the movie from the loader', async () => {
    renderApp(`/movies/${DUNE}`);
    expect(screen.getByText('Đang tải thông tin phim')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dune' }),
    ).toBeInTheDocument();
  });

  it('keeps the current page and shows progress until the movie is ready', async () => {
    let reply!: (response: Response) => void;
    movieReplies[DUNE] = () =>
      new Promise((resolve) => {
        reply = resolve;
      });
    renderApp();
    fireEvent.click(screen.getByText('Mở Dune'));
    expect(await screen.findByText('Đang mở trang')).toBeInTheDocument();
    expect(screen.getByText('Danh sách')).toBeInTheDocument();

    reply(await json({ data: movie(DUNE, 'Dune') }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dune' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Đang mở trang')).not.toBeInTheDocument();
  });

  it('reuses the cached movie when the customer comes back', async () => {
    const router = renderApp(`/movies/${DUNE}`);
    await screen.findByRole('heading', { level: 1, name: 'Dune' });
    await router.navigate('/');
    await router.navigate(`/movies/${DUNE}`);
    await screen.findByRole('heading', { level: 1, name: 'Dune' });
    expect(movieCalls(DUNE)).toHaveLength(1);
  });

  it('does not load the movie again when only the filters change', async () => {
    const router = renderApp(`/movies/${DUNE}`);
    await screen.findByRole('heading', { level: 1, name: 'Dune' });
    queryClient.removeQueries({ queryKey: ['movies'] });
    await router.navigate(`/movies/${DUNE}?format=3D`);
    expect(router.state.location.search).toBe('?format=3D');
    expect(movieCalls(DUNE)).toHaveLength(1);
  });

  it('cancels the pending movie when the customer picks another one', async () => {
    let aborted = false;
    movieReplies[DUNE] = (signal) => {
      signal?.addEventListener('abort', () => {
        aborted = true;
      });
      return hangUntilAborted(signal);
    };
    renderApp();
    fireEvent.click(screen.getByText('Mở Dune'));
    await waitFor(() => expect(movieCalls(DUNE)).toHaveLength(1));
    fireEvent.click(screen.getByText('Mở Hexed'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hexed' }),
    ).toBeInTheDocument();
    expect(aborted).toBe(true);
  });

  it('opens the movie when the customer clicks the same link twice', async () => {
    let attempt = 0;
    movieReplies[DUNE] = (signal) => {
      attempt += 1;
      return attempt === 1
        ? hangUntilAborted(signal)
        : json({ data: movie(DUNE, 'Dune') });
    };
    renderApp();
    fireEvent.click(screen.getByText('Mở Dune'));
    await waitFor(() => expect(attempt).toBe(1));
    fireEvent.click(screen.getByText('Mở Dune'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dune' }),
    ).toBeInTheDocument();
  });

  it('shows the not found screen for an unknown movie', async () => {
    movieReplies[DUNE] = () =>
      json(
        {
          error: { code: 'MOVIE_NOT_FOUND', message: 'Không tìm thấy phim' },
          requestId: 'r1',
        },
        404,
      );
    renderApp(`/movies/${DUNE}`);
    expect(
      await screen.findByRole('heading', { name: 'Không tìm thấy phim' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Về danh sách phim' }),
    ).toHaveAttribute('href', '/movies');
    expect(screen.queryByText('Thử lại')).not.toBeInTheDocument();
  });

  it('lets the customer retry after the API fails', async () => {
    let broken = true;
    movieReplies[DUNE] = () =>
      broken ? json(null, 429) : json({ data: movie(DUNE, 'Dune') });
    renderApp(`/movies/${DUNE}`);
    const retry = await screen.findByRole('button', { name: 'Thử lại' });
    broken = false;
    fireEvent.click(retry);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dune' }),
    ).toBeInTheDocument();
  });
});

describe('movie detail loader without a connection', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('reports the error instead of waiting for the connection', async () => {
    onlineManager.setOnline(false);
    movieReplies[DUNE] = () => Promise.reject(new TypeError('offline'));
    renderApp(`/movies/${DUNE}`);
    expect(
      await screen.findByRole('button', { name: 'Thử lại' }, { timeout: 3000 }),
    ).toBeInTheDocument();
  });
});

describe('prefetch loaders', () => {
  function args(url: string) {
    return {
      request: new Request(url),
      params: {},
    } as Parameters<typeof moviesLoader>[0];
  }

  it('starts the movie list with the filters in the URL without waiting', async () => {
    expect(
      moviesLoader(args('http://localhost/movies?q=dune&tab=coming-soon')),
    ).toBeNull();
    await waitFor(() => expect(callsTo('/movies?')).toHaveLength(1));
    const url = String(callsTo('/movies?')[0]![0]);
    expect(url).toContain('q=dune');
    expect(url).toContain('releaseState=coming-soon');
  });

  it('starts the featured and now showing movies of the home page', async () => {
    expect(homeLoader()).toBeNull();
    await waitFor(() => expect(callsTo('/movies')).toHaveLength(2));
  });

  it('never rejects when the API is down', async () => {
    fetchMock.mockImplementationOnce(() => Promise.reject(new Error('down')));
    expect(homeLoader()).toBeNull();
    await waitFor(() => expect(callsTo('/movies')).toHaveLength(2));
  });
});
