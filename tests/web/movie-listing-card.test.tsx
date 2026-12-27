// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { genreLabel } from '@skycinema/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { MovieListingCard } from '../../apps/web/src/features/movies/components/movie-listing-card';
import {
  mainGenre,
  splitGenres,
} from '../../apps/web/src/features/movies/genres';
import type {
  Genre,
  MovieDetail,
} from '../../apps/web/src/features/movies/types';

const genre = (id: string, name: string): Genre => ({ id, name, slug: id });
const DRAMA = genre('drama', 'Phim Chính Kịch');
const ACTION = genre('action', 'Phim Hành Động');
const COMEDY = genre('comedy', 'Phim Hài');

const movie: MovieDetail = {
  id: 'm1',
  title: 'Mùa Hoa Đá',
  originalTitle: null,
  description: '',
  durationMinutes: 118,
  releaseDate: '2026-12-20',
  ageRating: 'T13',
  status: 'active',
  genreIds: [DRAMA.id, ACTION.id],
  genres: [DRAMA, ACTION],
  posterUrl: null,
  backdropUrl: null,
  trailerUrl: null,
  director: null,
  cast: null,
  featuredRank: null,
  releaseState: 'now-showing',
  nextShowtime: {
    id: 's1',
    startsAt: '2030-01-05T12:30:00.000Z',
    cinemaName: 'SkyCinema Nguyễn Trãi',
  },
};

function renderCard(
  overrides: Partial<MovieDetail> = {},
  props: { bookingSearch?: string; selectedGenreIds?: string[] } = {},
) {
  render(
    <MemoryRouter>
      <MovieListingCard
        movie={{ ...movie, ...overrides }}
        onTrailer={() => undefined}
        {...props}
      />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('movie listing card', () => {
  it('shows the main genre, the nearest showtime and keeps the filters', () => {
    renderCard({}, { bookingSearch: '?format=IMAX' });
    expect(screen.getByText('Hành động')).toBeInTheDocument();
    expect(screen.getByText('19:30')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Đặt vé phim Mùa Hoa Đá' }),
    ).toHaveAttribute('href', '/movies/m1?format=IMAX#showtimes');
    expect(screen.queryByRole('button', { name: /trailer/ })).toBeNull();
  });

  it('prefers the genre the customer picked', () => {
    renderCard({}, { selectedGenreIds: [DRAMA.id] });
    expect(screen.getByText('Chính kịch')).toBeInTheDocument();
  });

  it('labels presale, upcoming and unscheduled movies', () => {
    renderCard({ releaseState: 'coming-soon' });
    expect(screen.getByRole('link', { name: /^Đặt vé trước/ })).toBeVisible();
    cleanup();

    renderCard({ releaseState: 'coming-soon', nextShowtime: null });
    expect(screen.getByText('Khởi chiếu 20/12')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Xem chi tiết/ })).toBeVisible();
    cleanup();

    renderCard({ nextShowtime: null });
    expect(screen.getByText('Chưa có lịch chiếu')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Đặt vé/ })).toBeNull();
  });
});

describe('genres', () => {
  it('shortens the names used by TMDB', () => {
    expect(genreLabel('Phim Khoa Học Viễn Tưởng')).toBe('Khoa học viễn tưởng');
    expect(genreLabel('Hành động')).toBe('Hành động');
    expect(genreLabel('Phim TV')).toBe('TV');
  });

  it('puts common genres first and keeps picked ones visible', () => {
    const all = [DRAMA, COMEDY, ACTION];
    expect(splitGenres(all, []).shown).toEqual([ACTION, COMEDY]);
    expect(splitGenres(all, [DRAMA.id])).toEqual({
      shown: [ACTION, COMEDY, DRAMA],
      rest: [DRAMA],
    });
    expect(mainGenre([DRAMA, ACTION])).toBe(ACTION);
    expect(mainGenre([])).toBeUndefined();
  });
});
