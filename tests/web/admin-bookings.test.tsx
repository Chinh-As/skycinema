// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StaffBookingListItem } from '@skycinema/contracts';

const apiMocks = vi.hoisted(() => ({
  fetchStaffBookings: vi.fn(),
  cancelBookingAdminRequest: vi.fn(),
  refundBookingAdmin: vi.fn(),
  retryBookingRefundAdmin: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ user: { role: 'admin' }, accessToken: 'admin-token' }),
}));

vi.mock('../../apps/web/src/components/ui/toast-context', () => ({
  useToast: () => ({ toast: apiMocks.toast }),
}));

vi.mock('../../apps/web/src/features/bookings/bookings-api', () => ({
  fetchStaffBookings: (...args: unknown[]) =>
    apiMocks.fetchStaffBookings(...args),
  cancelBookingAdminRequest: (...args: unknown[]) =>
    apiMocks.cancelBookingAdminRequest(...args),
  refundBookingAdmin: (...args: unknown[]) =>
    apiMocks.refundBookingAdmin(...args),
  retryBookingRefundAdmin: (...args: unknown[]) =>
    apiMocks.retryBookingRefundAdmin(...args),
}));

import AdminBookingsPage from '../../apps/web/src/features/bookings/pages/admin-bookings-page';

const cinemaId = '22222222-2222-4222-8222-222222222222';
const bookingId = '11111111-1111-4111-8111-111111111111';

function booking(
  refundStatus: 'none' | 'required' | 'pending' | 'failed' | 'refunded',
  status: 'cancelled' | 'confirmed' | 'expired' = 'cancelled',
  overrides: Partial<StaffBookingListItem> = {},
): StaffBookingListItem {
  return {
    bookingId,
    bookingCode: 'SKC-20261222-ABCD2345',
    status,
    showtimeId: 'showtime-1',
    movieTitle: 'Phim A',
    cinemaId,
    cinemaName: 'SkyCinema',
    roomName: 'Phòng 1',
    startsAtIso: '2099-12-22T20:00:00.000Z',
    customerNameMasked: 'N*** A***',
    seats: [{ code: 'A1', type: 'standard', priceVnd: 75000, seatCount: 1 }],
    totalVnd: 75000,
    refundStatus,
    refundAmountVnd: refundStatus === 'none' ? 0 : 75000,
    checkInStatus: 'not_checked_in',
    statusHistory:
      status === 'cancelled'
        ? [{ label: 'Khách hủy đơn', atIso: '2026-12-22T10:00:00.000Z' }]
        : [],
    ...overrides,
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/admin/bookings']}>
        <Routes>
          <Route path="/admin/bookings" element={<AdminBookingsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminBookingsPage (T060)', () => {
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
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the Core refund state and safely refreshes after a retry', async () => {
    apiMocks.fetchStaffBookings
      .mockResolvedValueOnce({
        bookings: [booking('pending')],
        cinemas: [{ cinemaId, name: 'SkyCinema' }],
      })
      .mockResolvedValue({
        bookings: [booking('refunded')],
        cinemas: [{ cinemaId, name: 'SkyCinema' }],
      });
    apiMocks.retryBookingRefundAdmin.mockResolvedValue({
      bookingId,
      bookingStatus: 'cancelled',
      refundStatus: 'refunded',
      refundAmountVnd: 75000,
      refundId: null,
    });

    renderPage();

    expect(
      (await screen.findAllByText('SKC-20261222-ABCD2345')).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Hoàn tiền: đang xử lý/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại hoàn tiền' }));

    expect(apiMocks.retryBookingRefundAdmin).toHaveBeenCalledWith(bookingId, {
      accessToken: 'admin-token',
    });
    expect(await screen.findByText(/Hoàn tiền: đã hoàn/)).toBeInTheDocument();
    expect(screen.getAllByText('Đã hủy').length).toBeGreaterThan(0);
  });

  it('cancels the selected Core booking and refreshes its refund state', async () => {
    apiMocks.fetchStaffBookings
      .mockResolvedValueOnce({
        bookings: [booking('none', 'confirmed')],
        cinemas: [{ cinemaId, name: 'SkyCinema' }],
      })
      .mockResolvedValue({
        bookings: [booking('pending')],
        cinemas: [{ cinemaId, name: 'SkyCinema' }],
      });
    apiMocks.cancelBookingAdminRequest.mockResolvedValue({
      bookingId,
      bookingStatus: 'cancelled',
      refundStatus: 'pending',
      refundAmountVnd: 75000,
      refundId: null,
    });

    renderPage();

    expect(
      (await screen.findAllByText('SKC-20261222-ABCD2345')).length,
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Hủy' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));

    expect(apiMocks.cancelBookingAdminRequest).toHaveBeenCalledWith(bookingId, {
      accessToken: 'admin-token',
    });
    expect(
      await screen.findByText(/Hoàn tiền: đang xử lý/),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Đã hủy').length).toBeGreaterThan(0);
  });

  it('filters bookings needing refund and hides refund button for expired unpaid bookings', async () => {
    const expiredUnpaid = booking('none', 'expired', {
      bookingId: '33333333-3333-4333-8333-333333333333',
      bookingCode: 'SKC-EXP-NONE',
    });
    const expiredRefundRequired = booking('required', 'expired', {
      bookingId: '44444444-4444-4444-8444-444444444444',
      bookingCode: 'SKC-EXP-REQ',
    });
    apiMocks.fetchStaffBookings.mockResolvedValue({
      bookings: [expiredUnpaid, expiredRefundRequired],
      cinemas: [{ cinemaId, name: 'SkyCinema' }],
    });

    renderPage();

    expect((await screen.findAllByText('SKC-EXP-NONE')).length).toBeGreaterThan(
      0,
    );
    expect(
      screen.queryByRole('button', { name: 'Hoàn tiền đơn' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cần hoàn tiền' }));
    expect(screen.queryByText('SKC-EXP-NONE')).not.toBeInTheDocument();
    expect(screen.getAllByText('SKC-EXP-REQ').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: 'Hoàn tiền đơn' }),
    ).toBeInTheDocument();
  });

  it('surfaces refundBookingAdmin errors in the aside panel alert and error toast', async () => {
    apiMocks.fetchStaffBookings.mockResolvedValue({
      bookings: [booking('required', 'expired')],
      cinemas: [{ cinemaId, name: 'SkyCinema' }],
    });
    apiMocks.refundBookingAdmin.mockRejectedValueOnce(
      new Error('Cổng thanh toán từ chối hoàn tiền'),
    );

    renderPage();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Hoàn tiền đơn' }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Cổng thanh toán từ chối hoàn tiền');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(apiMocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        description: 'Cổng thanh toán từ chối hoàn tiền',
      }),
    );
  });

  it('surfaces retryBookingRefundAdmin errors in the aside panel alert and error toast', async () => {
    apiMocks.fetchStaffBookings.mockResolvedValue({
      bookings: [booking('failed', 'cancelled')],
      cinemas: [{ cinemaId, name: 'SkyCinema' }],
    });
    apiMocks.retryBookingRefundAdmin.mockRejectedValueOnce(
      new Error('Không thể kết nối dịch vụ thanh toán'),
    );

    renderPage();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Thử lại hoàn tiền' }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không thể kết nối dịch vụ thanh toán');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(apiMocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        description: 'Không thể kết nối dịch vụ thanh toán',
      }),
    );
  });
});
