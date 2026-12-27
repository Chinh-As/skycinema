// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('@/lib/api', async (load) => ({
  ...(await load<typeof import('../../apps/web/src/lib/api')>()),
  apiGet: (path: string) => apiGet(path),
}));

import { FeaturedPanel } from '../../apps/web/src/features/movies/components/featured-panel';
import type { MovieDetail } from '../../apps/web/src/features/movies/types';

const MOVIE_ID = '00000000-0000-4000-8000-000000000301';
const CINEMA_ID = '00000000-0000-4000-8000-000000000401';

const movie: MovieDetail = {
  id: MOVIE_ID,
  title: 'Mùa Hoa Đá',
  originalTitle: null,
  description: 'Một câu chuyện trên cao nguyên.',
  durationMinutes: 118,
  releaseDate: '2026-12-20',
  ageRating: 'T13',
  status: 'active',
  genreIds: [CINEMA_ID],
  genres: [{ id: CINEMA_ID, name: 'Tâm lý', slug: 'tam-ly' }],
  posterUrl: null,
  backdropUrl: null,
  trailerUrl: null,
  director: null,
  cast: null,
  featuredRank: 1,
  releaseState: 'now-showing',
};

function showtime(id: string, overrides: object = {}) {
  return {
    id,
    movieId: MOVIE_ID,
    cinemaId: CINEMA_ID,
    roomId: CINEMA_ID,
    cinemaName: 'SkyCinema Nguyễn Trãi',
    roomName: 'Phòng 1',
    movieTitle: movie.title,
    ageRating: 'T13',
    durationMinutes: 118,
    posterUrl: null,
    format: '2D',
    startsAtIso: '2026-12-26T12:30:00.000Z',
    endsAtIso: '2026-12-26T14:28:00.000Z',
    status: 'on_sale',
    minPriceVnd: 95000,
    onlineBookingClosed: false,
    capacityAtSale: 60,
    prices: {},
    ...overrides,
  };
}

function renderPanel(target: MovieDetail) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <FeaturedPanel
          movie={target}
          live
          onTrailer={() => undefined}
          controls={null}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  apiGet.mockReset();
});

describe('featured movie panel', () => {
  it('links to the first showtime that can still be booked', async () => {
    const open = '00000000-0000-4000-8000-000000000902';
    apiGet.mockResolvedValue({
      data: [
        showtime('00000000-0000-4000-8000-000000000901', {
          onlineBookingClosed: true,
        }),
        showtime(open),
      ],
      pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
    });
    renderPanel(movie);
    const link = await screen.findByRole('link', { name: /Suất gần nhất/ });
    expect(link).toHaveAttribute('href', `/showtimes/${open}/seats`);
    expect(link).toHaveTextContent(
      'Suất gần nhất 19:30, Thứ 7 26/12 tại SkyCinema Nguyễn Trãi',
    );
    expect(screen.getByText('Tâm lý')).toBeInTheDocument();
  });

  it('uses the showtime sent with the movie without another request', () => {
    const id = '00000000-0000-4000-8000-000000000903';
    renderPanel({
      ...movie,
      nextShowtime: {
        id,
        startsAt: '2026-12-26T12:30:00.000Z',
        cinemaName: 'SkyCinema Nguyễn Trãi',
      },
    });
    expect(screen.getByRole('link', { name: /Suất gần nhất/ })).toHaveAttribute(
      'href',
      `/showtimes/${id}/seats`,
    );
    expect(screen.getByRole('link', { name: /Đặt vé/ })).toBeInTheDocument();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('does not invite booking when no showtime is open', () => {
    renderPanel({ ...movie, nextShowtime: null });
    expect(screen.getByText('Chưa có suất đang mở bán')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Đặt vé/ })).toBeNull();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('offers the trailer only when the movie has one', () => {
    renderPanel({ ...movie, nextShowtime: null });
    expect(screen.queryByRole('button', { name: /Xem trailer/ })).toBeNull();
    cleanup();
    renderPanel({
      ...movie,
      nextShowtime: null,
      trailerUrl: 'https://www.youtube.com/watch?v=mWjLTxrXsxk',
    });
    expect(
      screen.getByRole('button', { name: /Xem trailer/ }),
    ).toBeInTheDocument();
  });

  it('shows the wide image, then the poster, then generated art', () => {
    const { container } = renderPanel({
      ...movie,
      releaseState: 'coming-soon',
      backdropUrl: 'https://image.tmdb.org/t/p/w1280/wide.jpg',
      posterUrl: '/images/posters/mua-hoa-da.webp',
    });
    const image = () => container.querySelector('.featured-backdrop img');
    expect(image()).toHaveAttribute(
      'srcset',
      'https://image.tmdb.org/t/p/w780/wide.jpg 780w, https://image.tmdb.org/t/p/w1280/wide.jpg 1280w',
    );
    fireEvent.error(image()!);
    expect(image()).toHaveAttribute('src', '/images/posters/mua-hoa-da.webp');
    fireEvent.error(image()!);
    expect(image()).toBeNull();
    expect(container.querySelector('.featured-backdrop svg')).not.toBeNull();
  });

  it('shows the release date and no booking button for upcoming movies', () => {
    renderPanel({
      ...movie,
      releaseState: 'coming-soon',
      releaseDate: '2027-01-10',
    });
    expect(screen.getByText('Khởi chiếu 10/01/2027')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Đặt vé/ })).toBeNull();
    expect(apiGet).not.toHaveBeenCalled();
  });
});
