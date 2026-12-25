// @vitest-environment jsdom
import { createElement } from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { it, expect, vi, afterEach } from 'vitest';
import PaymentPreviewLayout from '../apps/web/src/features/payments/payment-preview-layout';
vi.mock('../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ accessToken: null }),
}));
vi.mock('../apps/web/src/features/bookings/bookings-api', () => ({
  fetchBookingById: async () => ({
    bookingId: 'one',
    bookingCode: 'SKC-20261220-TEST',
    status: 'pending_payment',
    paymentTransactionRef: 'tx',
    seats: [{ code: 'G7' }],
    totalVnd: 90000,
    movieTitle: 'Phim thử',
  }),
  fetchBookingPaymentStatus: async () => ({ status: 'succeeded' }),
}));
afterEach(cleanup);
it('waits for Core even when Payment succeeded and the URL claims success', async () => {
  const client = new QueryClient();
  render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        MemoryRouter,
        {
          initialEntries: [
            '/payments/result?bookingRef=SKC-20261220-TEST&status=succeeded',
          ],
        },
        createElement(PaymentPreviewLayout),
      ),
    ),
  );
  expect(
    await screen.findByText(/SKC-20261220-TEST · Đang xác nhận đặt vé/),
  ).toBeTruthy();
  expect(screen.queryByText('Đặt vé thành công')).toBeNull();
});
it('renders live payment for a live booking ref even when preview mode is disabled', async () => {
  const client = new QueryClient();
  render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        MemoryRouter,
        {
          initialEntries: [
            '/payments/result?bookingRef=SKC-20261220-TEST&status=succeeded',
          ],
        },
        createElement(PaymentPreviewLayout, { previewEnabled: false }),
      ),
    ),
  );
  expect(
    await screen.findByText(/SKC-20261220-TEST · Đang xác nhận đặt vé/),
  ).toBeTruthy();
});
