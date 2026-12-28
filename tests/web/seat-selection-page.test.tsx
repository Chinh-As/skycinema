// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SeatItem,
  SeatHoldSession,
  ShowtimeSeatMapData,
} from '../../apps/web/src/features/bookings/seat-map-logic';

const api = vi.hoisted(() => {
  class Stub extends Error {
    conflictSeatIds: string[] = [];
  }
  return {
    SeatConflictError: Stub,
    SeatUnavailableError: class extends Error {},
    OnlineSalesClosedError: class extends Error {},
    ShowtimeNotFoundError: class extends Error {},
    fetchShowtimeSeatMap: vi.fn(),
    fetchOnSaleShowtimes: vi.fn(),
    createSeatHold: vi.fn(),
    releaseSeatHold: vi.fn(),
  };
});

vi.mock('../../apps/web/src/features/bookings/seat-map-api', () => api);
vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ accessToken: null, user: null }),
}));
vi.mock('../../apps/web/src/features/bookings/use-seat-map-stream', () => ({
  useSeatMapStream: () => ({ isConnected: true }),
}));

import SeatSelectionPage from '../../apps/web/src/features/bookings/pages/seat-selection-page';

function seat(id: string, col: number, overrides: Partial<SeatItem> = {}) {
  return {
    id,
    code: id.replace('seat-', ''),
    row: 'A',
    col,
    type: 'standard',
    status: 'available',
    priceVnd: 75_000,
    studentPriceVnd: 60_000,
    seatCount: 1,
    ...overrides,
  } as SeatItem;
}

function seatMap(
  showtimeId: string,
  activeHold: SeatHoldSession | null = null,
): ShowtimeSeatMapData {
  return {
    showtimeId,
    movieId: 'movie-1',
    movieTitle: 'Interstellar',
    ageRating: 'P',
    formatLabel: '2D',
    durationMinutes: 120,
    cinemaId: 'cinema-1',
    cinemaName: 'SkyCinema',
    roomName: 'Phòng 1',
    startsAtIso: '2099-01-01T12:00:00.000Z',
    serverNowIso: new Date().toISOString(),
    rows: ['A'],
    seats: [seat('seat-A1', 1), seat('seat-A2', 2), seat('seat-A3', 3)],
    activeHold,
  };
}

function SwitchLink() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => void navigate('/showtimes/st-2/seats')}
    >
      go-st-2
    </button>
  );
}

function renderPage(client?: QueryClient) {
  const queryClient =
    client ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/showtimes/st-1/seats']}>
        <SwitchLink />
        <Routes>
          <Route
            path="/showtimes/:showtimeId/seats"
            element={<SeatSelectionPage />}
          />
          <Route path="/checkout/:holdId" element={<div>Checkout route</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

async function pickOneSeat() {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Tăng số lượng vé Người lớn' }),
  );
  const button = await screen.findByRole('button', {
    name: /Ghế A1, Ghế đơn/,
  });
  fireEvent.click(button);
  await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'));
  return button;
}

describe('SeatSelectionPage reducer integration', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
    });
    api.fetchShowtimeSeatMap.mockImplementation((showtimeId: string) =>
      Promise.resolve(seatMap(showtimeId)),
    );
    api.fetchOnSaleShowtimes.mockResolvedValue([]);
    api.releaseSeatHold.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it('does not restart a cached hold countdown when returning to the seat page', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const receivedAt = now - 90_000;
    const serverThen = receivedAt - 30_000;
    const hold: SeatHoldSession = {
      holdId: 'cached-hold',
      showtimeId: 'st-1',
      seatIds: ['seat-A1'],
      expiresAtIso: new Date(serverThen + 300_000).toISOString(),
      subtotalVnd: 75_000,
    };
    const map = seatMap('st-1', hold);
    map.serverNowIso = new Date(serverThen).toISOString();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    client.setQueryData(['showtime-seat-map', 'st-1', false], map, {
      updatedAt: receivedAt,
    });
    api.fetchShowtimeSeatMap.mockImplementation(() => new Promise(() => {}));
    renderPage(client);
    expect(await screen.findByText('03:30')).toBeVisible();
    expect(screen.queryByText('05:00')).toBeNull();
    client.clear();
  });

  it('resets tickets and seats when the showtime really changes', async () => {
    renderPage();
    await pickOneSeat();

    fireEvent.click(screen.getByRole('button', { name: 'go-st-2' }));

    const next = await screen.findByRole('button', { name: /Ghế A1, Ghế đơn/ });
    await waitFor(() => expect(next).toHaveAttribute('aria-pressed', 'false'));
    expect(api.fetchShowtimeSeatMap).toHaveBeenCalledWith(
      'st-2',
      expect.anything(),
    );
    expect(
      screen.getByRole('button', { name: 'Giảm số lượng vé Người lớn' }),
    ).toBeDisabled();
  });

  it('counts only selected seats while a guest edits a restored hold', async () => {
    const hold: SeatHoldSession = {
      holdId: 'hold-1',
      showtimeId: 'st-1',
      seatIds: ['seat-C2', 'seat-C3'],
      studentSeatIds: [],
      expiresAtIso: new Date(Date.now() + 300_000).toISOString(),
      serverNowIso: new Date().toISOString(),
      subtotalVnd: 150_000,
    };
    const map = {
      ...seatMap('st-1', hold),
      rows: ['C', 'D'],
      seats: [
        seat('seat-C2', 2, { row: 'C', status: 'held_by_me' }),
        seat('seat-C3', 3, { row: 'C', status: 'held_by_me' }),
        seat('seat-D2', 2, { row: 'D', priceVnd: 95_000 }),
        seat('seat-D3', 3, { row: 'D', priceVnd: 95_000 }),
      ],
    };
    api.fetchShowtimeSeatMap.mockResolvedValue(map);
    const queryClient = renderPage();

    const c2 = await screen.findByRole('button', { name: /Ghế C2,/ });
    const c3 = screen.getByRole('button', { name: /Ghế C3,/ });
    const d2 = screen.getByRole('button', { name: /Ghế D2,/ });
    const d3 = screen.getByRole('button', { name: /Ghế D3,/ });
    expect(c2).toHaveAttribute('aria-pressed', 'true');
    expect(c3).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByText(/150\.000/)).toHaveLength(2);

    fireEvent.click(c2);
    expect(c2).toHaveAttribute('aria-pressed', 'false');
    expect(c2).toHaveAccessibleName(/Bạn đang giữ/);
    expect(c2).toBeEnabled();
    expect(c3).toHaveAttribute('aria-pressed', 'true');
    for (const button of screen.getAllByRole('button', {
      name: 'Xác nhận đổi ghế',
    })) {
      expect(button).toBeDisabled();
    }

    fireEvent.click(c2);
    expect(c2).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(c2);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn ghế C3' }));
    expect(c3).toHaveAttribute('aria-pressed', 'false');
    expect(c3).toHaveAccessibleName(/Bạn đang giữ/);

    fireEvent.click(d3);
    fireEvent.click(d2);
    expect(d2).toHaveAttribute('aria-pressed', 'true');
    expect(d3).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByText(/190\.000/)).toHaveLength(2);
    expect(screen.getByText('2 / 8 chỗ')).toBeInTheDocument();
    expect(screen.getByText('Thời gian giữ ghế còn lại')).toBeInTheDocument();
    for (const button of screen.getAllByRole('button', {
      name: 'Xác nhận đổi ghế',
    })) {
      expect(button).toBeEnabled();
    }
    expect(api.createSeatHold).not.toHaveBeenCalled();
    expect(api.releaseSeatHold).not.toHaveBeenCalled();

    api.fetchShowtimeSeatMap.mockResolvedValue({
      ...map,
      seats: map.seats.map((item) =>
        item.id === 'seat-D2' ? { ...item, status: 'held_by_other' } : item,
      ),
    });
    await queryClient.invalidateQueries({ queryKey: ['showtime-seat-map'] });
    await waitFor(() => expect(d2).toBeDisabled());
    expect(d2).toHaveAttribute('aria-pressed', 'false');
    expect(d3).toHaveAttribute('aria-pressed', 'true');
    expect(c2).toHaveAccessibleName(/Bạn đang giữ/);
    expect(c3).toHaveAccessibleName(/Bạn đang giữ/);
    expect(screen.getByText('1 / 8 chỗ')).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Xác nhận đổi ghế' })[0],
    ).toBeDisabled();
  });

  it('shows the expiry dialog once when a restored hold runs out and clears the selection', async () => {
    const hold: SeatHoldSession = {
      holdId: 'hold-1',
      showtimeId: 'st-1',
      seatIds: ['seat-A1'],
      studentSeatIds: [],
      expiresAtIso: new Date(Date.now() + 1200).toISOString(),
      serverNowIso: new Date().toISOString(),
      subtotalVnd: 75_000,
    };
    api.fetchShowtimeSeatMap.mockResolvedValue(seatMap('st-1', hold));

    renderPage();

    const dialog = await screen.findByRole(
      'dialog',
      { name: 'Hết thời gian giữ ghế' },
      { timeout: 4000 },
    );
    expect(within(dialog).getByText('A1')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Giảm số lượng vé Người lớn' }),
      ).toBeDisabled(),
    );
    expect(api.releaseSeatHold).toHaveBeenCalledTimes(1);
    expect(api.releaseSeatHold).toHaveBeenCalledWith('hold-1', {
      accessToken: null,
    });
  });

  it('releases a late hold response from an old showtime instead of applying it', async () => {
    let resolveHold: (value: SeatHoldSession) => void = () => undefined;
    api.createSeatHold.mockReturnValue(
      new Promise<SeatHoldSession>((resolve) => {
        resolveHold = resolve;
      }),
    );

    renderPage();
    await pickOneSeat();
    fireEvent.click(
      screen.getAllByRole('button', { name: /Giữ ghế & Tiếp tục/ })[0],
    );
    await waitFor(() => expect(api.createSeatHold).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'go-st-2' }));
    await waitFor(() =>
      expect(api.fetchShowtimeSeatMap).toHaveBeenCalledWith(
        'st-2',
        expect.anything(),
      ),
    );

    resolveHold({
      holdId: 'late-hold',
      showtimeId: 'st-1',
      seatIds: ['seat-A1'],
      studentSeatIds: [],
      expiresAtIso: new Date(Date.now() + 300_000).toISOString(),
      subtotalVnd: 75_000,
    });

    await waitFor(() =>
      expect(api.releaseSeatHold).toHaveBeenCalledWith('late-hold', {
        accessToken: null,
      }),
    );
    expect(screen.queryByText('Checkout route')).toBeNull();
    expect(
      await screen.findByRole('button', { name: /Ghế A1, Ghế đơn/ }),
    ).toHaveAttribute('aria-pressed', 'false');
  });
});
