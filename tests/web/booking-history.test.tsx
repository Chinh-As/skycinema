// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserBookingListResponse } from '@skycinema/contracts';

type UserBookingItem = UserBookingListResponse['data']['bookings'][number];

const mocks = vi.hoisted(() => ({
  fetchMyBookings: vi.fn(),
  auth: {
    user: null as { id: string } | null,
    accessToken: null as string | null,
    isBootstrapping: false,
  },
}));

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => mocks.auth,
}));

vi.mock('../../apps/web/src/features/bookings/bookings-api', () => ({
  fetchMyBookings: (...args: unknown[]) => mocks.fetchMyBookings(...args),
}));

import BookingHistoryPage from '../../apps/web/src/features/bookings/pages/booking-history-page';

const SERVER_NOW_ISO = '2026-12-24T10:00:00.000Z';

function bookingItem(
  overrides: Partial<UserBookingItem> = {},
): UserBookingItem {
  return {
    bookingId: '11111111-1111-4111-8111-111111111111',
    bookingCode: 'SKC-20261224-ABCD2345',
    status: 'confirmed',
    showtimeId: 'showtime-1',
    movieTitle: 'Đào, Phở và Piano',
    cinemaId: '22222222-2222-4222-8222-222222222222',
    cinemaName: 'SkyCinema Nguyễn Trãi',
    roomName: 'Phòng 03',
    startsAtIso: '2026-12-31T19:30:00.000Z',
    seats: [{ code: 'A1', type: 'standard', priceVnd: 75_000, seatCount: 1 }],
    totalVnd: 75_000,
    holdExpiresAtIso: null,
    createdAtIso: '2026-12-24T09:00:00.000Z',
    refundStatus: 'none',
    refundAmountVnd: 0,
    ...overrides,
  };
}

function listResponse(
  overrides: Partial<UserBookingListResponse['data']> = {},
): UserBookingListResponse['data'] {
  return {
    bookings: [],
    counts: { upcoming: 0, history: 0 },
    pagination: { page: 1, pageSize: 4, total: 0, totalPages: 1 },
    serverNowIso: SERVER_NOW_ISO,
    ...overrides,
  };
}

function renderHistory() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/bookings']}>
        <Routes>
          <Route path="/bookings" element={<BookingHistoryPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BookingHistoryPage', () => {
  beforeEach(() => {
    mocks.auth = {
      user: null,
      accessToken: null,
      isBootstrapping: false,
    };
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('renders the unauthenticated sign-in prompt without fetching bookings', () => {
    renderHistory();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Vé của tôi' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Đăng nhập để xem vé của bạn',
      }),
    ).toBeInTheDocument();
    expect(mocks.fetchMyBookings).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(
      screen.getByRole('link', { name: 'Xem lịch chiếu' }),
    ).toHaveAttribute('href', '/showtimes');
    expect(
      screen.getByRole('link', { name: 'Tra cứu vé ngay' }),
    ).toHaveAttribute('href', '/lookup');
  });

  it('renders live bookings, tabs, counts, pagination and real refund labels', async () => {
    mocks.auth = {
      user: { id: 'user-1' },
      accessToken: 'user-token',
      isBootstrapping: false,
    };

    const pendingBooking = bookingItem({
      bookingId: '11111111-1111-4111-8111-111111111111',
      bookingCode: 'SKC-20261224-PENDING1',
      status: 'pending_payment',
      movieTitle: 'Phim Chờ Thanh Toán',
      holdExpiresAtIso: '2026-12-24T10:04:00.000Z',
    });

    mocks.fetchMyBookings
      .mockResolvedValueOnce(
        listResponse({
          bookings: [pendingBooking],
          counts: { upcoming: 5, history: 2 },
          pagination: { page: 1, pageSize: 4, total: 5, totalPages: 2 },
        }),
      )
      .mockResolvedValueOnce(
        listResponse({
          bookings: [pendingBooking],
          counts: { upcoming: 5, history: 2 },
          pagination: { page: 2, pageSize: 4, total: 5, totalPages: 2 },
        }),
      )
      .mockResolvedValueOnce(
        listResponse({
          bookings: [
            bookingItem({
              bookingId: '33333333-3333-4333-8333-333333333333',
              bookingCode: 'SKC-20261224-REFUNDED',
              status: 'cancelled',
              movieTitle: 'Phim Đã Hoàn Tiền',
              refundStatus: 'refunded',
              refundAmountVnd: 75_000,
            }),
            bookingItem({
              bookingId: '44444444-4444-4444-8444-444444444444',
              bookingCode: 'SKC-20261224-REFUNDERR',
              status: 'cancelled',
              movieTitle: 'Phim Hoàn Tiền Lỗi',
              refundStatus: 'failed',
              refundAmountVnd: 75_000,
            }),
          ],
          counts: { upcoming: 5, history: 2 },
          pagination: { page: 1, pageSize: 4, total: 2, totalPages: 1 },
        }),
      );

    renderHistory();

    expect(await screen.findByText('Phim Chờ Thanh Toán')).toBeInTheDocument();
    expect(mocks.fetchMyBookings).toHaveBeenCalledWith(
      { tab: 'upcoming', page: 1, pageSize: 4 },
      expect.objectContaining({ accessToken: 'user-token' }),
    );
    expect(screen.queryByText('Dữ liệu mẫu')).toBeNull();
    expect(screen.queryByText(/Hoàn tiền giả lập/)).toBeNull();
    expect(screen.getByText(/Còn 04:00/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Tiếp tục thanh toán' }),
    ).toHaveAttribute(
      'href',
      `/payments?bookingId=${pendingBooking.bookingId}`,
    );
    expect(
      screen.getByRole('tab', { name: 'Sắp tới (5)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: 'Lịch sử (2)' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Trang 1 / 2 · 5 đơn')).toBeInTheDocument();

    for (const link of screen.getAllByRole('link', { name: /Đặt vé mới/ })) {
      expect(link).toHaveAttribute('href', '/showtimes');
    }
    expect(
      document.querySelectorAll('a[href*="demo-showtime-01"]').length,
    ).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Trang 2' }));
    await waitFor(() => {
      expect(mocks.fetchMyBookings).toHaveBeenCalledWith(
        { tab: 'upcoming', page: 2, pageSize: 4 },
        expect.objectContaining({ accessToken: 'user-token' }),
      );
    });
    await waitFor(() => {
      expect(
        screen.getByRole('tab', { name: 'Lịch sử (2)' }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Lịch sử (2)' }));
    expect(await screen.findByText('Phim Đã Hoàn Tiền')).toBeInTheDocument();
    expect(mocks.fetchMyBookings).toHaveBeenLastCalledWith(
      { tab: 'history', page: 1, pageSize: 4 },
      expect.objectContaining({ accessToken: 'user-token' }),
    );
    expect(screen.getByText('Phim Hoàn Tiền Lỗi')).toBeInTheDocument();
    expect(screen.getByText(/Đã hoàn tiền/)).toBeInTheDocument();
    expect(screen.getByText(/Hoàn tiền thất bại/)).toBeInTheDocument();
    expect(screen.queryByText(/Hoàn tiền giả lập/)).toBeNull();
  });

  it('renders the error state and retries the query', async () => {
    mocks.auth = {
      user: { id: 'user-1' },
      accessToken: 'user-token',
      isBootstrapping: false,
    };
    mocks.fetchMyBookings
      .mockRejectedValueOnce(new Error('Mất kết nối'))
      .mockResolvedValueOnce(
        listResponse({
          bookings: [
            bookingItem({
              bookingCode: 'SKC-20261224-RETRY234',
              movieTitle: 'Phim Sau Khi Thử Lại',
            }),
          ],
          counts: { upcoming: 1, history: 0 },
          pagination: { page: 1, pageSize: 4, total: 1, totalPages: 1 },
        }),
      );

    renderHistory();

    expect(
      await screen.findByText('Không thể tải lịch sử đặt chỗ'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Phim Sau Khi Thử Lại')).toBeInTheDocument();
    expect(mocks.fetchMyBookings).toHaveBeenCalledTimes(2);
  });

  it('renders an empty state with a /showtimes CTA when the tab has no bookings', async () => {
    mocks.auth = {
      user: { id: 'user-1' },
      accessToken: 'user-token',
      isBootstrapping: false,
    };
    mocks.fetchMyBookings.mockResolvedValueOnce(listResponse());

    renderHistory();

    expect(
      await screen.findByText('Chưa có đơn đặt chỗ nào trong mục này'),
    ).toBeInTheDocument();
    const ctas = screen.getAllByRole('link', { name: 'Đặt vé mới' });
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) {
      expect(cta).toHaveAttribute('href', '/showtimes');
    }
    expect(
      screen.getByRole('tab', { name: 'Sắp tới (0)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: 'Lịch sử (0)' }),
    ).toBeInTheDocument();
  });

  it('ticks down pending hold countdown every second and refetches when expired', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(SERVER_NOW_ISO));

    mocks.auth = {
      user: { id: 'user-1' },
      accessToken: 'user-token',
      isBootstrapping: false,
    };

    const expiringBooking = bookingItem({
      bookingId: '55555555-5555-4555-8555-555555555555',
      bookingCode: 'SKC-20261224-EXPIRING',
      status: 'pending_payment',
      movieTitle: 'Phim Sắp Hết Giữ Ghế',
      holdExpiresAtIso: '2026-12-24T10:00:02.000Z',
    });

    mocks.fetchMyBookings
      .mockResolvedValueOnce(
        listResponse({
          bookings: [expiringBooking],
          counts: { upcoming: 1, history: 0 },
          pagination: { page: 1, pageSize: 4, total: 1, totalPages: 1 },
        }),
      )
      .mockResolvedValueOnce(
        listResponse({
          bookings: [{ ...expiringBooking, status: 'expired' }],
          counts: { upcoming: 0, history: 1 },
          pagination: { page: 1, pageSize: 4, total: 1, totalPages: 1 },
        }),
      );

    renderHistory();

    expect(await screen.findByText(/Còn 00:02/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Tiếp tục thanh toán' }),
    ).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByText(/Còn 00:01/)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    await waitFor(() => {
      expect(mocks.fetchMyBookings).toHaveBeenCalledTimes(2);
    });
    expect(
      screen.queryByRole('link', { name: 'Tiếp tục thanh toán' }),
    ).toBeNull();
  });
});
