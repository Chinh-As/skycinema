// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { MovieDto, ScheduleItem } from '@skycinema/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../apps/web/src/components/ui/toast';
import { revalidateOnPathChange } from '../../apps/web/src/features/movies/loaders';
import MovieDetailPage from '../../apps/web/src/features/movies/pages/movie-detail-page';
import MoviesPage from '../../apps/web/src/features/movies/pages/movies-page';
import ShowtimesPage from '../../apps/web/src/features/movies/pages/showtimes-page';
import { toMovieDetail } from '../../apps/web/src/features/movies/api/movies-api';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DUNE = uuid(301);
const HEXED = uuid(302);
const CINEMA = uuid(401);
const DRAMA = { id: uuid(211), name: 'Phim Chính Kịch', slug: 'chinh-kich' };
const ACTION = { id: uuid(212), name: 'Phim Hành Động', slug: 'hanh-dong' };

const dune: MovieDto = {
  id: DUNE,
  title: 'Dune: Hành Tinh Cát',
  originalTitle: 'Dune: Part Three',
  description: 'Mô tả phim.',
  durationMinutes: 150,
  releaseDate: '2026-12-15',
  ageRating: 'T13',
  status: 'active',
  releaseState: 'now-showing',
  posterUrl: null,
  backdropUrl: null,
  trailerUrl: 'https://www.youtube.com/watch?v=mWjLTxrXsxk',
  director: null,
  cast: null,
  featuredRank: null,
  genres: [DRAMA],
  nextShowtime: null,
};

function showtime(
  n: number,
  movieId: string,
  movieTitle: string,
  startsAtIso: string,
): ScheduleItem {
  return {
    id: uuid(n),
    movieId,
    movieTitle,
    ageRating: 'T13',
    durationMinutes: 150,
    posterUrl: null,
    cinemaId: CINEMA,
    cinemaName: 'SkyCinema Nguyễn Trãi',
    roomId: uuid(501),
    roomName: 'Phòng 1',
    format: '2D',
    status: 'on_sale',
    capacityAtSale: 60,
    startsAtIso,
    endsAtIso: new Date(Date.parse(startsAtIso) + 150 * 60_000).toISOString(),
    minPriceVnd: 75_000,
    onlineBookingClosed: false,
    prices: { standard: 75_000 },
  } as ScheduleItem;
}

const schedule = [
  showtime(901, HEXED, 'Hexed', '2030-01-05T03:00:00.000Z'),
  showtime(902, DUNE, dune.title, '2030-01-06T15:30:00.000Z'),
  showtime(903, HEXED, 'Hexed', '2030-01-06T03:00:00.000Z'),
];

const requests: URL[] = [];
let related: MovieDto[] = [];
let availability: { showtimeId: string; availability: string }[] | null = [];

function showtimeOptions() {
  const unique = (values: string[]) => [...new Set(values)].sort();
  const dayOf = (iso: string) =>
    new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
  return {
    data: {
      dates: unique(schedule.map((row) => dayOf(row.startsAtIso))),
      cinemas: [
        ...new Map(
          schedule.map((row) => [
            row.cinemaId,
            { id: row.cinemaId, name: row.cinemaName },
          ]),
        ).values(),
      ],
      movies: [
        ...new Map(
          schedule.map((row) => [
            row.movieId,
            {
              id: row.movieId,
              title: row.movieTitle,
              dates: unique(
                schedule
                  .filter((other) => other.movieId === row.movieId)
                  .map((other) => dayOf(other.startsAtIso)),
              ),
            },
          ]),
        ).values(),
      ].sort((a, b) => a.title.localeCompare(b.title, 'vi')),
    },
  };
}

function reply(url: URL) {
  const { pathname, searchParams: query } = url;
  if (pathname.endsWith('/genres')) return { data: [DRAMA, ACTION] };
  if (pathname.endsWith('/showtime-options')) return showtimeOptions();
  if (pathname.endsWith('/seat-availability')) {
    if (!availability) throw new Error('seat availability is down');
    return { data: availability };
  }
  if (pathname.endsWith('/related')) return { data: related };
  if (pathname.endsWith('/suggestions')) return { data: [dune] };
  if (pathname.endsWith('/movies')) {
    return {
      data: [dune],
      pagination: { page: 1, pageSize: 8, total: 1 },
    };
  }
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const data = schedule.filter(
    (row) =>
      (!query.get('movieId') || row.movieId === query.get('movieId')) &&
      (!query.get('date') ||
        day.format(new Date(row.startsAtIso)) === query.get('date')),
  );
  return { data, pagination: { page: 1, pageSize: 100, total: data.length } };
}

function lastRequest(path: string) {
  return requests.filter((url) => url.pathname.endsWith(path)).at(-1)!
    .searchParams;
}

function lastListRequest() {
  return requests
    .filter(
      (url) =>
        url.pathname.endsWith('/movies') &&
        url.searchParams.get('pageSize') !== '1',
    )
    .at(-1)!.searchParams;
}

function open(url: string, element: ReactNode, loaderData: unknown = null) {
  const path = url.split('?')[0]!;
  const router = createMemoryRouter(
    [
      {
        path,
        element,
        loader: () => loaderData,
        shouldRevalidate: revalidateOnPathChange,
      },
    ],
    { initialEntries: [url] },
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  requests.length = 0;
  related = [];
  availability = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(input, 'http://localhost');
      requests.push(url);
      return new Response(JSON.stringify(reply(url)), {
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('movie list', () => {
  it('filters by many genres, sorts and shows the number of results', async () => {
    const router = open('/movies', <MoviesPage />);
    expect(await screen.findByText('Tìm thấy 1 phim')).toBeInTheDocument();
    expect(lastListRequest().get('sort')).toBe('nextShowtime');

    fireEvent.click(await screen.findByRole('button', { name: 'Hành động' }));
    fireEvent.click(screen.getByRole('button', { name: /^Thêm/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Chính kịch' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Chính kịch' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.change(screen.getByLabelText('Sắp xếp'), {
      target: { value: 'newest' },
    });
    await waitFor(() =>
      expect(Object.fromEntries(lastListRequest())).toMatchObject({
        genreId: `${ACTION.id},${DRAMA.id}`,
        sort: '-releaseDate',
        page: '1',
      }),
    );
    const search = new URLSearchParams(router.state.location.search);
    expect(search.get('genre')).toBe(`${ACTION.id},${DRAMA.id}`);
    expect(search.get('sort')).toBe('newest');
  });

  it('counts both tabs and suspends showtime filters for coming soon', async () => {
    open('/movies?format=3D', <MoviesPage />);
    expect(
      await screen.findByRole('tab', { name: 'Đang chiếu 1 phim' }),
    ).toHaveAttribute('aria-selected', 'true');
    const comingSoon = await screen.findByRole('tab', {
      name: 'Sắp chiếu 1 phim',
    });
    fireEvent.click(comingSoon);
    await waitFor(() =>
      expect(lastListRequest().get('releaseState')).toBe('coming-soon'),
    );
    expect(lastListRequest().has('format')).toBe(false);
    expect(screen.getByRole('button', { name: /^Bộ lọc/ })).toBeDisabled();
    expect(screen.getByText(/đang tạm ngưng/)).toBeInTheDocument();
  });

  it('applies the filter panel only on submit and removes one condition', async () => {
    const router = open('/movies', <MoviesPage />);
    const trigger = await screen.findByRole('button', { name: 'Bộ lọc' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'IMAX' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Áp dụng' })).toBeNull();
    expect(router.state.location.search).toBe('');

    fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: 'IMAX' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: 'IMAX' }));
    fireEvent.change(screen.getByLabelText('Khung giờ'), {
      target: { value: 'evening' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    expect(router.state.location.search).toBe('?format=IMAX&slot=evening');
    expect(
      screen.getByRole('button', { name: 'Bộ lọc (2)' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ lọc IMAX' }));
    expect(router.state.location.search).toBe('?slot=evening');
  });

  it('opens the trailer from a card', async () => {
    open('/movies', <MoviesPage />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Xem trailer phim Dune/ }),
    );
    expect(
      await screen.findByTitle(`Trailer phim ${dune.title}`),
    ).toBeInTheDocument();
  });

  it('does not call the API with an invalid genre id', async () => {
    open('/movies?genre=abc', <MoviesPage />);
    expect(
      await screen.findByText('Chưa tìm thấy bộ phim phù hợp'),
    ).toBeInTheDocument();
    expect(requests.some((url) => url.pathname.endsWith('/movies'))).toBe(
      false,
    );
  });
});

describe('movie suggestions', () => {
  it('explains why a movie matches a person name', async () => {
    dune.cast = 'Timothée Chalamet, Zendaya';
    open('/movies', <MoviesPage />);
    const input = await screen.findByPlaceholderText(
      'Tên phim, đạo diễn, diễn viên',
    );
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'chala' } });
    expect(
      await screen.findByRole('option', {
        name: /Diễn viên Timothée Chalamet/,
      }),
    ).toBeInTheDocument();
    dune.cast = null;
  });
});

describe('movie detail', () => {
  const openDetail = (overrides: Partial<MovieDto> = {}) =>
    open('/movies/dune', <MovieDetailPage />, {
      movie: toMovieDetail({ ...dune, ...overrides }),
    });

  it('explains the age rating, original title and links genres', async () => {
    openDetail();
    expect(
      await screen.findByText('Dành cho người từ đủ 13 tuổi'),
    ).toBeVisible();
    expect(screen.getByText('Dune: Part Three')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Chính kịch/ })).toHaveAttribute(
      'href',
      `/movies?genre=${DRAMA.id}`,
    );
    expect(
      screen.getByRole('button', { name: 'Xem trailer' }),
    ).toBeInTheDocument();
  });

  it('opens the full cast in place', async () => {
    openDetail({
      cast: 'Timothée Chalamet, Zendaya, Florence Pugh, Jason Momoa',
    });
    expect(await screen.findByText(/Florence Pugh…$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm' }));
    expect(screen.getByText(/Florence Pugh, Jason Momoa$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thu gọn' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('hides the trailer button and a repeated original title', async () => {
    openDetail({ trailerUrl: null, originalTitle: dune.title });
    await screen.findByText('Dành cho người từ đủ 13 tuổi');
    expect(screen.queryByRole('button', { name: 'Xem trailer' })).toBeNull();
    expect(screen.queryByText(/Tên gốc/)).toBeNull();
  });

  it('lists movies of the same genre and hides the empty section', async () => {
    related = [{ ...dune, id: HEXED, title: 'Hexed' }];
    openDetail();
    const section = within(
      await screen.findByRole('region', { name: 'Phim cùng thể loại' }),
    );
    expect(section.getByRole('link', { name: 'Hexed' })).toHaveAttribute(
      'href',
      `/movies/${HEXED}`,
    );
    cleanup();
    related = [];
    openDetail();
    await waitFor(() =>
      expect(
        requests.filter((url) => url.pathname.endsWith('/related')),
      ).toHaveLength(2),
    );
    expect(
      screen.queryByRole('region', { name: 'Phim cùng thể loại' }),
    ).toBeNull();
  });

  it('marks days without showtimes and shows the end time', async () => {
    openDetail();
    const strip = within(
      await screen.findByRole('group', { name: 'Chọn ngày chiếu' }),
    );
    expect(strip.getByRole('button', { name: /05\/01/ })).toHaveTextContent(
      'không có suất chiếu',
    );
    const day = strip.getByRole('button', { name: /06\/01/ });
    expect(day).not.toHaveTextContent('không có suất chiếu');
    expect(day).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('link', { name: /22:30\s*, dự kiến kết thúc 01:00/ }),
    ).toHaveAttribute('href', `/showtimes/${uuid(902)}/seats`);
  });
});

describe('showtimes page', () => {
  it('filters by movie and opens its first day', async () => {
    const router = open('/showtimes', <ShowtimesPage />);
    const select = await screen.findByLabelText('Phim');
    await within(select).findByRole('option', { name: dune.title });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tất cả phim', dune.title, 'Hexed']);

    fireEvent.change(select, { target: { value: DUNE } });
    await waitFor(() =>
      expect(Object.fromEntries(lastRequest('/showtimes'))).toMatchObject({
        movieId: DUNE,
        date: '2030-01-06',
      }),
    );
    expect(router.state.location.search).toBe(`?movie=${DUNE}`);
    expect(await screen.findByRole('link', { name: /22:30/ })).toBeVisible();
    expect(screen.queryByRole('link', { name: /10:00/ })).toBeNull();
  });

  it('offers a day when the movie is not shown on the chosen one', async () => {
    const router = open(
      `/showtimes?movie=${DUNE}&date=2030-01-05`,
      <ShowtimesPage />,
    );
    expect(
      await screen.findByText(/Dune: Hành Tinh Cát không chiếu vào/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Xem .*06\/01/ }));
    expect(await screen.findByRole('link', { name: /22:30/ })).toBeVisible();
    expect(router.state.location.search).toContain('date=2030-01-06');
  });

  it('marks nearly full and sold out showtimes', async () => {
    availability = [{ showtimeId: uuid(901), availability: 'low' }];
    open('/showtimes', <ShowtimesPage />);
    expect(
      await screen.findByRole('link', { name: /10:00.*Sắp hết chỗ/ }),
    ).toBeVisible();
    expect(
      requests.filter((url) => url.pathname.endsWith('/showtime-options')),
    ).toHaveLength(1);
    cleanup();

    availability = [{ showtimeId: uuid(901), availability: 'sold-out' }];
    open('/showtimes', <ShowtimesPage />);
    expect(await screen.findByText('Hết chỗ')).toBeVisible();
    expect(screen.queryByRole('link', { name: /10:00/ })).toBeNull();
  });

  it('still lists showtimes when seat availability fails', async () => {
    availability = null;
    open('/showtimes', <ShowtimesPage />);
    expect(await screen.findByRole('link', { name: /10:00/ })).toBeVisible();
  });

  it('ignores a movie that no longer has showtimes', async () => {
    open(`/showtimes?movie=${uuid(999)}`, <ShowtimesPage />);
    expect(await screen.findByRole('link', { name: /10:00/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xóa bộ lọc' })).toBeDisabled();
  });
});
