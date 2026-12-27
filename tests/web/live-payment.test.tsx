// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BookingRecord } from '../../apps/web/src/features/bookings/bookings-logic';

const apiMocks = vi.hoisted(() => ({
  fetchBookingById: vi.fn(),
  fetchBookingPaymentStatus: vi.fn(),
  simulateBookingPayment: vi.fn(),
}));

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ accessToken: 'payment-token' }),
}));

vi.mock('../../apps/web/src/features/bookings/bookings-api', () => ({
  fetchBookingById: (...args: unknown[]) => apiMocks.fetchBookingById(...args),
  fetchBookingPaymentStatus: (...args: unknown[]) =>
    apiMocks.fetchBookingPaymentStatus(...args),
  simulateBookingPayment: (...args: unknown[]) =>
    apiMocks.simulateBookingPayment(...args),
}));

import LivePayment from '../../apps/web/src/features/payments/live-payment';

const BOOKING_REF = 'SKC-20261224-ABCD2345';
const BOOKING_ID = '11111111-1111-4111-8111-111111111111';

function makeBooking(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    bookingId: BOOKING_ID,
    bookingCode: BOOKING_REF,
    ticketCode: null,
    canSimulatePayment: true,
    paymentTransactionRef: 'tx-1',
    showtimeId: 'showtime-1',
    movieTitle: 'Phim Thử Nghiệm',
    ageRating: 'P',
    formatLabel: '2D',
    cinemaId: 'cinema-1',
    cinemaName: 'SkyCinema',
    roomName: 'Phòng 1',
    startsAtIso: '2026-12-25T12:00:00.000Z',
    customerNameMasked: 'A***',
    customerEmailMasked: 'a***@example.com',
    customerEmailNormalized: 'a@example.com',
    seats: [
      {
        code: 'A1',
        type: 'standard',
        priceVnd: 75000,
        seatCount: 1,
      },
    ],
    combos: [],
    seatsSubtotalVnd: 75000,
    combosSubtotalVnd: 0,
    totalVnd: 75000,
    status: 'pending_payment',
    checkInStatus: 'not_checked_in',
    checkedInAtIso: null,
    checkedInBy: null,
    holdExpiresAtIso: new Date(Date.now() + 5 * 60_000).toISOString(),
    createdAtIso: '2026-12-24T00:00:00.000Z',
    statusHistory: [],
    demoMode: false,
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location">
      {location.pathname}
      {location.search}
    </div>
  );
}

function renderLivePayment(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/payments"
            element={<LivePayment reference={BOOKING_REF} />}
          />
          <Route
            path="/payments/result"
            element={
              path === '/payments' ? (
                <LocationProbe />
              ) : (
                <LivePayment reference={BOOKING_REF} />
              )
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LivePayment', () => {
  it('opens trusted MoMo Sandbox checkout and hides simulator controls', async () => {
    apiMocks.fetchBookingById.mockResolvedValue(makeBooking());
    apiMocks.fetchBookingPaymentStatus.mockResolvedValue({
      paymentTransactionId: 'tx-1',
      status: 'pending',
      gateway: 'momo_sandbox',
      gatewayCheckoutUrl: 'https://test-payment.momo.vn/v2/gateway/pay',
    });
    renderLivePayment('/payments');
    expect(
      await screen.findByRole('link', { name: 'Mở MoMo Sandbox' }),
    ).toHaveAttribute('href', 'https://test-payment.momo.vn/v2/gateway/pay');
    expect(
      screen.queryByRole('button', { name: 'Xác nhận thanh toán' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Mô phỏng thất bại' }),
    ).not.toBeInTheDocument();
  });
  it('removes the sandbox link at the server deadline before the next poll', async () => {
    apiMocks.fetchBookingById.mockResolvedValue(
      makeBooking({
        serverNowIso: '2031-01-01T00:00:00.000Z',
        holdExpiresAtIso: '2031-01-01T00:00:00.500Z',
      }),
    );
    apiMocks.fetchBookingPaymentStatus.mockResolvedValue({
      paymentTransactionId: 'tx-1',
      status: 'pending',
      gateway: 'momo_sandbox',
      gatewayCheckoutUrl: 'https://test-payment.momo.vn/v2/gateway/pay',
    });
    renderLivePayment('/payments');
    const link = await screen.findByRole('link', { name: 'Mở MoMo Sandbox' });
    await waitFor(() => expect(link).not.toBeInTheDocument(), {
      timeout: 2000,
    });
    expect(apiMocks.fetchBookingById.mock.calls.length).toBeGreaterThanOrEqual(
      2,
    );
  });
  it.each([null, 'https://evil.example/pay'])(
    'waits without exposing invalid MoMo URL %s or trusting browser resultCode',
    async (gatewayCheckoutUrl) => {
      apiMocks.fetchBookingById.mockResolvedValue(makeBooking());
      apiMocks.fetchBookingPaymentStatus.mockResolvedValue({
        paymentTransactionId: 'tx-1',
        status: 'pending',
        gateway: 'momo_sandbox',
        gatewayCheckoutUrl,
      });
      renderLivePayment('/payments/result?resultCode=0');
      expect(
        await screen.findByText('Đang khởi tạo giao dịch MoMo Sandbox…'),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'Mở MoMo Sandbox' }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('Đặt vé thành công')).not.toBeInTheDocument();
    },
  );
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('redirects an expired transaction to the payment result page', async () => {
    apiMocks.fetchBookingById.mockResolvedValue(makeBooking());
    apiMocks.fetchBookingPaymentStatus.mockResolvedValue({
      paymentTransactionId: 'tx-1',
      status: 'expired',
    });

    renderLivePayment('/payments');

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/payments/result?bookingRef=${BOOKING_REF}`,
      );
    });
  });

  it('shows the expired state when already on the result page', async () => {
    apiMocks.fetchBookingById.mockResolvedValue(makeBooking());
    apiMocks.fetchBookingPaymentStatus.mockResolvedValue({
      paymentTransactionId: 'tx-1',
      status: 'expired',
    });

    renderLivePayment('/payments/result');

    expect(
      await screen.findByText('Đã hết hạn thanh toán'),
    ).toBeInTheDocument();
  });

  it('resets simulation state when the payment transaction changes', async () => {
    apiMocks.fetchBookingById.mockResolvedValue(makeBooking());
    apiMocks.fetchBookingPaymentStatus
      .mockResolvedValueOnce({
        paymentTransactionId: 'tx-1',
        status: 'pending',
      })
      .mockResolvedValue({
        paymentTransactionId: 'tx-2',
        status: 'pending',
      });
    apiMocks.simulateBookingPayment.mockResolvedValue(undefined);

    renderLivePayment('/payments');

    const confirmButton = await screen.findByRole('button', {
      name: 'Xác nhận thanh toán',
    });
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(apiMocks.simulateBookingPayment).toHaveBeenCalledWith(
        BOOKING_ID,
        'tx-1',
        'succeeded',
        'payment-token',
      );
    });
    expect(apiMocks.fetchBookingPaymentStatus).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Xác nhận thanh toán' }),
      ).toBeEnabled();
    });
  });
});
