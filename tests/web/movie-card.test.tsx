// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { MovieCard } from '../../apps/web/src/features/movies/components/movie-card';
import { showtimeLabel } from '../../apps/web/src/features/movies/next-showtime';
import type { MovieListItem } from '../../apps/web/src/features/movies/types';

const nextShowtime = {
  id: '00000000-0000-4000-8000-000000000901',
  startsAt: '2030-01-05T12:30:00.000Z',
  cinemaName: 'SkyCinema Nguyễn Trãi',
};

const movie: MovieListItem = {
  id: '00000000-0000-4000-8000-000000000301',
  title: 'Mùa Hoa Đá',
  originalTitle: null,
  description: '',
  durationMinutes: 118,
  releaseDate: '2026-12-20',
  ageRating: 'T13',
  status: 'active',
  genreIds: [],
  posterUrl: null,
  backdropUrl: null,
  trailerUrl: null,
  director: null,
  cast: null,
  featuredRank: null,
  releaseState: 'now-showing',
};

function renderCard(overrides: Partial<MovieListItem>) {
  render(
    <MemoryRouter>
      <MovieCard movie={{ ...movie, ...overrides }} />
    </MemoryRouter>,
  );
}

const bookLink = () => screen.queryByRole('link', { name: /Đặt vé/ });
const detailLink = () => screen.queryByRole('link', { name: /Chi tiết/ });

afterEach(cleanup);

describe('movie card', () => {
  it('shows the nearest showtime with a booking link', () => {
    renderCard({ nextShowtime });
    expect(screen.getByText(/19:30, .*05\/01/)).toBeInTheDocument();
    expect(bookLink()).toHaveAttribute('href', `/movies/${movie.id}#showtimes`);
    expect(detailLink()).toBeNull();
  });

  it('says there is no schedule instead of inviting booking', () => {
    renderCard({ nextShowtime: null });
    expect(screen.getByText('Chưa có lịch chiếu')).toBeInTheDocument();
    expect(bookLink()).toBeNull();
    expect(detailLink()).toBeInTheDocument();
  });

  it('lets customers book an upcoming movie that is on presale', () => {
    renderCard({ releaseState: 'coming-soon', nextShowtime });
    expect(bookLink()).toBeInTheDocument();
  });

  it('shows only the release date for upcoming movies without showtimes', () => {
    renderCard({ releaseState: 'coming-soon', nextShowtime: null });
    expect(screen.getByText(/Khởi chiếu 20\/12/)).toBeInTheDocument();
    expect(screen.queryByText('Chưa có lịch chiếu')).toBeNull();
    expect(bookLink()).toBeNull();
  });

  it('keeps working when the API does not send showtimes yet', () => {
    renderCard({});
    expect(screen.queryByText('Chưa có lịch chiếu')).toBeNull();
    expect(bookLink()).toBeInTheDocument();
  });
});

describe('showtime label', () => {
  it('compares days in Vietnam time', () => {
    const startsAt = '2026-12-27T17:30:00.000Z';
    expect(showtimeLabel(startsAt, new Date('2026-12-27T16:00:00Z'))).toMatch(
      /^00:30, .*28\/12$/,
    );
    expect(showtimeLabel(startsAt, new Date('2026-12-27T17:10:00Z'))).toBe(
      '00:30, hôm nay',
    );
  });
});
