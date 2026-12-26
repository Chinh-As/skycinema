// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cinemas = [
  { id: 'c1', name: 'SkyCinema Nguyễn Trãi' },
  { id: 'c2', name: 'SkyCinema Hải Châu' },
];

function showtime(id: string, startsAt: string, overrides: object = {}) {
  return {
    id,
    movieId: 'm1',
    cinemaId: 'c2',
    roomName: 'Phòng 01',
    format: '2D',
    startsAt,
    priceFrom: 95000,
    soldOut: false,
    onlineBookingClosed: false,
    movie: {
      id: 'm1',
      title: 'Dư Âm',
      ageRating: 'T13',
      durationMinutes: 94,
      posterUrl: null,
    },
    ...overrides,
  };
}

const list = vi.fn();
vi.mock('../../apps/web/src/features/movies/api/showtimes-api', () => ({
  showtimesApi: {
    list: (params: unknown) => list(params),
    listCinemas: () => Promise.resolve(cinemas),
  },
}));

import { QuickBooking } from '../../apps/web/src/features/movies/components/quick-booking';

function SeatPage() {
  return <p>Ghế của suất {useParams().id}</p>;
}

function picker(name: string) {
  return screen.getByRole('combobox', { name });
}

beforeEach(() => {
  list.mockResolvedValue([
    showtime('s1', '2026-12-27T01:00:00.000Z', { onlineBookingClosed: true }),
    showtime('s2', '2026-12-27T12:30:00.000Z'),
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<QuickBooking />} />
          <Route path="/showtimes/:id/seats" element={<SeatPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
});

afterEach(() => {
  cleanup();
  list.mockReset();
});

describe('quick booking', () => {
  it('walks from cinema to seats with the pointer', async () => {
    fireEvent.click(picker('Rạp'));
    fireEvent.click(await screen.findByRole('option', { name: /Hải Châu/ }));

    expect(picker('Phim')).toHaveAttribute('aria-expanded', 'true');
    expect(picker('Phim')).toHaveFocus();
    fireEvent.click(await screen.findByRole('option', { name: /Dư Âm/ }));

    expect(picker('Suất chiếu')).toHaveAttribute('aria-expanded', 'true');
    const day = screen.getByRole('group', { name: 'CN 27/12' });
    const closed = within(day).getByRole('option', { name: /08:00/ });
    expect(closed).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(closed);
    expect(picker('Suất chiếu')).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(within(day).getByRole('option', { name: /19:30/ }));
    expect(screen.queryByRole('option')).toBeNull();
    expect(screen.getByText(/giá từ/)).toHaveTextContent('95.000');

    fireEvent.click(screen.getByRole('button', { name: 'Chọn ghế' }));
    expect(screen.getByText('Ghế của suất s2')).toBeInTheDocument();
  });

  it('opens the step that is still missing', async () => {
    fireEvent.click(picker('Suất chiếu'));
    expect(picker('Rạp')).toHaveAttribute('aria-expanded', 'true');
    expect(picker('Rạp')).toHaveFocus();
    fireEvent.keyDown(picker('Rạp'), { key: 'Escape' });
    expect(picker('Rạp')).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Chọn ghế' }));
    expect(picker('Rạp')).toHaveAttribute('aria-expanded', 'true');
    await screen.findByRole('option', { name: /Hải Châu/ });
  });

  it('works from the keyboard and keeps focus on the chosen field', async () => {
    const cinema = picker('Rạp');
    cinema.focus();
    fireEvent.keyDown(cinema, { key: 'ArrowDown' });
    const option = await screen.findByRole('option', { name: /Hải Châu/ });
    fireEvent.keyDown(cinema, { key: 'h' });
    expect(cinema).toHaveAttribute('aria-activedescendant', option.id);
    fireEvent.keyDown(cinema, { key: 'Enter' });
    expect(cinema).toHaveTextContent('SkyCinema Hải Châu');
    expect(cinema).toHaveAttribute('aria-expanded', 'false');
    expect(cinema).toHaveFocus();
    expect(list).toHaveBeenCalledWith({ cinemaId: 'c2' });
  });
});
