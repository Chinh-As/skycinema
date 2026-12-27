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
import {
  MemoryRouter,
  Route,
  RouterProvider,
  Routes,
  createMemoryRouter,
  useLocation,
} from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LookupBookingSummary } from '@skycinema/contracts';
import type { BookingRecord } from '../../apps/web/src/features/bookings/bookings-logic';

const bookingId = '11111111-1111-4111-8111-111111111111';
const bookingCode = 'SKC-20261222-ABCD2345';

const bookingMocks = vi.hoisted(() => {
  class BookingNotFoundError extends Error {
    readonly code = 'BOOKING_NOT_FOUND';

    constructor(id: string) {
      super(`Không tìm thấy đơn đặt chỗ "${id}".`);
      this.name = 'BookingNotFoundError';
    }
  }
  return {
    BookingNotFoundError,
    fetchBookingById: vi.fn(),
    cancelBookingRequest: vi.fn(),
    cancelBookingPreview: vi.fn(),
    retryBookingRefund: vi.fn(),
    createBookingPayment: vi.fn(),
    lookupGuestBooking: vi.fn(),
    toast: vi.fn(),
  };
});

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ accessToken: 'user-token', user: { id: 'user-1' } }),
}));

vi.mock('../../apps/web/src/components/ui/toast-context', () => ({
  useToast: () => ({ toast: bookingMocks.toast }),
}));

vi.mock('../../apps/web/src/features/bookings/bookings-api', () => ({
  BookingNotFoundError: bookingMocks.BookingNotFoundError,
  fetchBookingById: (...args: unknown[]) =>
    bookingMocks.fetchBookingById(...args),
  cancelBookingRequest: (...args: unknown[]) =>
    bookingMocks.cancelBookingRequest(...args),
  cancelBookingPreview: (...args: unknown[]) =>
    bookingMocks.cancelBookingPreview(...args),
  retryBookingRefund: (...args: unknown[]) =>
    bookingMocks.retryBookingRefund(...args),
  createBookingPayment: (...args: unknown[]) =>
    bookingMocks.createBookingPayment(...args),
  lookupGuestBooking: (...args: unknown[]) =>
    bookingMocks.lookupGuestBooking(...args),
}));

import BookingDetailPage from '../../apps/web/src/features/bookings/pages/booking-detail-page';
import TicketLookupPage, {
  ticketLookupAction,
} from '../../apps/web/src/features/bookings/pages/ticket-lookup-page';

function bookingRecord(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    bookingId,
    bookingCode,
    ticketCode: 'TKT-0001',
    tickets: [
      {
        ticketCode: 'TKT-0001',
        seatCode: 'A1',
        qrPayload: 'qr-payload-1',
        status: 'valid',
      },
    ],
    showtimeId: 'showtime-1',
    movieTitle: 'Interstellar',
    ageRating: 'P',
    formatLabel: '2D Phụ đề',
    cinemaId: '22222222-2222-4222-8222-222222222222',
    cinemaName: 'SkyCinema Nguyễn Trãi',
    roomName: 'Phòng 1',
    startsAtIso: '2099-12-22T20:00:00.000Z',
    customerNameMasked: 'Nguyễn Văn A',
    customerEmailMasked: 'ng***@example.com',
    customerEmailNormalized: 'nguyen@example.com',
    customerPhoneDisplay: '0901234567',
    visibility: 'full',
    qrPayload: 'qr-payload-1',
    serverNowIso: new Date().toISOString(),
    seats: [{ code: 'A1', type: 'standard', priceVnd: 75_000, seatCount: 1 }],
    combos: [
      {
        id: 'combo-1',
        name: 'Bắp nước',
        description: '',
        priceVnd: 50_000,
        quantity: 1,
      },
    ],
    seatsSubtotalVnd: 75_000,
    combosSubtotalVnd: 50_000,
    totalVnd: 125_000,
    status: 'confirmed',
    refundStatus: 'none',
    refundAmountVnd: 0,
    checkInStatus: 'not_checked_in',
    checkedInAtIso: null,
    checkedInBy: null,
    holdExpiresAtIso: '2099-12-22T19:55:00.000Z',
    createdAtIso: '2026-12-22T10:00:00.000Z',
    statusHistory: [],
    demoMode: false,
    ...overrides,
  };
}

const lookupSummary: LookupBookingSummary = {
  id: bookingId,
  bookingCode,
  status: 'confirmed',
  showtimeId: 'showtime-1',
  movieTitle: 'Interstellar',
  cinemaName: 'SkyCinema Nguyễn Trãi',
  roomName: 'Phòng 1',
  startsAtIso: '2026-12-25T12:00:00.000Z',
  seatCodes: ['A1', 'A2'],
  totalVnd: 150_000,
  holdExpiresAtIso: '2026-12-25T11:50:00.000Z',
  customerNameMasked: 'Nguyễn Văn A',
  customerEmailMasked: 'ng***@example.com',
  customerPhoneMasked: '090***567',
};

function LocationProbe() {
  const location = useLocation();
  return <div>{`${location.pathname}${location.search}`}</div>;
}

function renderBookingDetail() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/bookings/${bookingId}`]}>
        <Routes>
          <Route path="/bookings/:bookingId" element={<BookingDetailPage />} />
          <Route path="/payments/checkout" element={<LocationProbe />} />
          <Route path="/lookup" element={<div>Lookup route</div>} />
          <Route path="/bookings" element={<div>Bookings route</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

function renderLookup() {
  const router = createMemoryRouter(
    [
      {
        path: '/lookup',
        Component: TicketLookupPage,
        action: ticketLookupAction,
      },
      {
        path: '/bookings/:bookingId',
        element: <div>Booking detail route</div>,
      },
    ],
    { initialEntries: ['/lookup'] },
  );
  const view = render(<RouterProvider router={router} />);
  return { ...view, router };
}

function fillLookup(code: string, email: string) {
  fireEvent.change(screen.getByLabelText(/Mã đặt chỗ/), {
    target: { value: code },
  });
  fireEvent.change(screen.getByLabelText(/Email đặt vé/), {
    target: { value: email },
  });
}

describe('BookingDetailPage', () => {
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
    vi.resetAllMocks();
  });

  it('renders the not-found empty state for BookingNotFoundError', async () => {
    bookingMocks.fetchBookingById.mockRejectedValueOnce(
      new bookingMocks.BookingNotFoundError(bookingId),
    );

    renderBookingDetail();

    expect(
      await screen.findByText('Không tìm thấy đơn đặt chỗ'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Về danh sách vé' }),
    ).toHaveAttribute('href', '/bookings');
  });

  it('renders a generic error state and retries the query', async () => {
    bookingMocks.fetchBookingById
      .mockRejectedValueOnce(new Error('Mất kết nối'))
      .mockResolvedValueOnce(bookingRecord());

    renderBookingDetail();

    expect(
      await screen.findByText('Không thể tải chi tiết đặt chỗ'),
    ).toBeInTheDocument();
    expect(screen.getByText('Mất kết nối')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect((await screen.findAllByText('Interstellar')).length).toBeGreaterThan(
      0,
    );
    expect(bookingMocks.fetchBookingById).toHaveBeenCalledTimes(2);
  });

  it('shows the boarding pass and completes a live cancel with refund status and toast', async () => {
    bookingMocks.fetchBookingById
      .mockResolvedValueOnce(bookingRecord())
      .mockResolvedValueOnce(
        bookingRecord({
          status: 'cancelled',
          refundStatus: 'refunded',
          refundAmountVnd: 125_000,
          ticketCode: null,
          qrPayload: null,
          tickets: [],
          statusHistory: [
            {
              label: 'Khách hủy đơn',
              atIso: '2026-12-24T10:00:00.000Z',
            },
          ],
        }),
      );
    bookingMocks.cancelBookingRequest.mockResolvedValue({
      bookingId,
      bookingStatus: 'cancelled',
      refundStatus: 'refunded',
      refundAmountVnd: 125_000,
      refundId: null,
    });

    renderBookingDetail();

    expect(
      await screen.findByText('SkyCinema Boarding Pass'),
    ).toBeInTheDocument();
    expect(screen.getByText('TKT-0001')).toBeInTheDocument();
    expect(screen.getAllByText('Interstellar').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Hủy đặt chỗ' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xác nhận hủy đặt chỗ' }),
    );

    expect(bookingMocks.cancelBookingRequest).toHaveBeenCalledWith(bookingId, {
      accessToken: 'user-token',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      new RegExp(`Đã hủy đơn ${bookingCode}; hoàn tiền .* thành công\\.`),
    );
    expect(
      await screen.findByText(/Trạng thái hoàn tiền: refunded/),
    ).toBeInTheDocument();
    expect(bookingMocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Đã hủy đặt chỗ',
        variant: 'success',
        description: expect.stringContaining(`Đã hủy đơn ${bookingCode}`),
      }),
    );
    expect(bookingMocks.fetchBookingById).toHaveBeenCalledTimes(2);
  });

  it('retries a failed refund for a cancelled booking', async () => {
    const cancelledBase = bookingRecord({
      status: 'cancelled',
      refundStatus: 'failed',
      refundAmountVnd: 125_000,
      ticketCode: null,
      qrPayload: null,
      tickets: [],
    });
    bookingMocks.fetchBookingById
      .mockResolvedValueOnce(cancelledBase)
      .mockResolvedValueOnce({ ...cancelledBase, refundStatus: 'refunded' });
    bookingMocks.retryBookingRefund.mockResolvedValue({
      bookingId,
      bookingStatus: 'cancelled',
      refundStatus: 'refunded',
      refundAmountVnd: 125_000,
      refundId: null,
    });

    renderBookingDetail();

    expect(
      await screen.findByText(/Trạng thái hoàn tiền: failed/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại hoàn tiền' }));

    expect(bookingMocks.retryBookingRefund).toHaveBeenCalledWith(bookingId, {
      accessToken: 'user-token',
    });
    expect(
      await screen.findByText(/Trạng thái hoàn tiền: refunded/),
    ).toBeInTheDocument();
    expect(bookingMocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Đã hoàn tiền', variant: 'success' }),
    );
  });

  it('allows cancelling a pending_payment booking with refundStatus none and invalidates seat map cache', async () => {
    bookingMocks.fetchBookingById
      .mockResolvedValueOnce(
        bookingRecord({
          status: 'pending_payment',
          ticketCode: null,
          qrPayload: null,
          tickets: [],
          visibility: 'full',
        }),
      )
      .mockResolvedValueOnce(
        bookingRecord({
          status: 'cancelled',
          refundStatus: 'none',
          refundAmountVnd: 0,
          ticketCode: null,
          qrPayload: null,
          tickets: [],
        }),
      );
    bookingMocks.cancelBookingRequest.mockResolvedValue({
      bookingId,
      bookingStatus: 'cancelled',
      refundStatus: 'none',
      refundAmountVnd: 0,
      refundId: null,
    });

    const { queryClient } = renderBookingDetail();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đặt chỗ' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xác nhận hủy đặt chỗ' }),
    );

    expect(await screen.findByRole('status')).toHaveTextContent(
      `Đã hủy đơn ${bookingCode} và giải phóng ghế.`,
    );
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['showtime-seat-map', 'showtime-1'],
    });
  });

  it('stops both retry actions when the server hold elapses on the open page', async () => {
    bookingMocks.fetchBookingById.mockResolvedValue(
      bookingRecord({
        status: 'pending_payment',
        visibility: 'full',
        serverNowIso: '2031-01-01T00:00:00.000Z',
        holdExpiresAtIso: '2031-01-01T00:00:00.500Z',
      }),
    );
    renderBookingDetail();
    await screen.findByRole('button', { name: 'Thanh toán ngay' });
    await screen.findByText(
      /Đã hết thời gian thanh toán/,
      {},
      { timeout: 2000 },
    );
    expect(
      screen.queryAllByRole('button', {
        name: /Thanh toán ngay|Tiếp tục thanh toán/,
      }),
    ).toHaveLength(0);
    expect(bookingMocks.createBookingPayment).not.toHaveBeenCalled();
  });
  it.each(['Thanh toán ngay', 'Tiếp tục thanh toán'])(
    '%s creates a new payment attempt instead of opening the failed transaction',
    async (buttonName) => {
      bookingMocks.fetchBookingById.mockResolvedValueOnce(
        bookingRecord({
          status: 'pending_payment',
          paymentTransactionRef: 'tx-failed',
          ticketCode: null,
          qrPayload: null,
          tickets: [],
          visibility: 'full',
          holdExpiresAtIso: '2099-12-22T19:55:00.000Z',
          serverNowIso: new Date().toISOString(),
        }),
      );
      bookingMocks.createBookingPayment.mockResolvedValue({
        checkoutUrl:
          'https://pay.skycinema.example/payments/checkout?session=abc123',
        transactionId: 'tx-1',
      });

      renderBookingDetail();

      fireEvent.click(await screen.findByRole('button', { name: buttonName }));

      expect(
        await screen.findByText('/payments/checkout?session=abc123'),
      ).toBeInTheDocument();
      expect(bookingMocks.createBookingPayment).toHaveBeenCalledWith(
        bookingId,
        {
          accessToken: 'user-token',
        },
      );
      expect(bookingMocks.createBookingPayment).toHaveBeenCalledTimes(1);
    },
  );

  it('disables both payment buttons while creating a transaction and allows retry after an error', async () => {
    bookingMocks.fetchBookingById.mockResolvedValue(
      bookingRecord({
        status: 'pending_payment',
        ticketCode: null,
        qrPayload: null,
        tickets: [],
      }),
    );
    let failPayment: (error: Error) => void = () => undefined;
    bookingMocks.createBookingPayment.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          failPayment = reject;
        }),
    );
    renderBookingDetail();
    const top = await screen.findByRole('button', { name: 'Thanh toán ngay' });
    const bottom = screen.getByRole('button', { name: 'Tiếp tục thanh toán' });
    fireEvent.click(top);
    expect(top).toBeDisabled();
    expect(bottom).toBeDisabled();
    fireEvent.click(bottom);
    expect(bookingMocks.createBookingPayment).toHaveBeenCalledTimes(1);
    failPayment(new Error('Payment temporarily unavailable'));
    await waitFor(() => expect(top).toBeEnabled());
    expect(bottom).toBeEnabled();
    expect(bookingMocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Không thể khởi tạo thanh toán',
        variant: 'error',
      }),
    );
    bookingMocks.createBookingPayment.mockResolvedValueOnce({
      checkoutUrl: '/payments/checkout?session=retried',
      transactionId: 'tx-retried',
    });
    fireEvent.click(bottom);
    expect(
      await screen.findByText('/payments/checkout?session=retried'),
    ).toBeInTheDocument();
    expect(bookingMocks.createBookingPayment).toHaveBeenCalledTimes(2);
  });

  it.each([
    { visibility: 'masked' as const },
    { holdExpiresAtIso: '2000-01-01T00:00:00.000Z' },
  ])(
    'does not offer payment for a masked or expired booking: %j',
    async (overrides) => {
      bookingMocks.fetchBookingById.mockResolvedValueOnce(
        bookingRecord({
          status: 'pending_payment',
          ticketCode: null,
          qrPayload: null,
          tickets: [],
          ...overrides,
        }),
      );
      renderBookingDetail();
      await screen.findByText('Không có vé QR hợp lệ');
      expect(
        screen.queryByRole('button', { name: 'Thanh toán ngay' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Tiếp tục thanh toán' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'Thanh toán ngay' }),
      ).not.toBeInTheDocument();
      expect(bookingMocks.createBookingPayment).not.toHaveBeenCalled();
    },
  );

  it('updates the active query cache key immediately when cancelling a demo booking', async () => {
    const demoBooking = bookingRecord({ demoMode: true });
    const cancelledDemo = bookingRecord({
      demoMode: true,
      status: 'cancelled',
      ticketCode: null,
      qrPayload: null,
      tickets: [],
      statusHistory: [
        { label: 'Đã hủy đơn mẫu', atIso: '2026-12-24T10:00:00.000Z' },
      ],
    });
    bookingMocks.fetchBookingById.mockResolvedValueOnce(demoBooking);
    bookingMocks.cancelBookingPreview.mockResolvedValue({
      booking: cancelledDemo,
      refundedVnd: 125_000,
    });

    const { queryClient } = renderBookingDetail();

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đặt chỗ' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Xác nhận hủy đặt chỗ' }),
    );

    await waitFor(() => {
      expect(
        queryClient.getQueryData(['booking-detail', bookingId, true]),
      ).toEqual(cancelledDemo);
    });
    expect(bookingMocks.cancelBookingPreview).toHaveBeenCalledWith(bookingId);
    expect(bookingMocks.cancelBookingRequest).not.toHaveBeenCalled();
    expect(bookingMocks.fetchBookingById).toHaveBeenCalledTimes(1);
    expect(bookingMocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Đã hủy đặt chỗ', variant: 'info' }),
    );
  });
});

describe('TicketLookupPage', () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it('shows validation errors for empty or invalid input without calling lookupGuestBooking', async () => {
    renderLookup();

    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));

    expect(
      await screen.findByText(
        'Vui lòng nhập mã đặt chỗ (VD: SKC-20261220-8F2K).',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Email đặt vé không đúng định dạng.'),
    ).toBeInTheDocument();
    expect(bookingMocks.lookupGuestBooking).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Mã đặt chỗ/), {
      target: { value: bookingCode },
    });
    fireEvent.change(screen.getByLabelText(/Email đặt vé/), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));

    expect(
      await screen.findByText('Email đặt vé không đúng định dạng.'),
    ).toBeInTheDocument();
    expect(bookingMocks.lookupGuestBooking).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByLabelText(/Email đặt vé/)).toHaveFocus(),
    );
  });

  it('focuses the first invalid field and keeps the typed values', async () => {
    renderLookup();
    fillLookup('ab', 'guest@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));

    expect(
      await screen.findByText(
        'Vui lòng nhập mã đặt chỗ (VD: SKC-20261220-8F2K).',
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText(/Mã đặt chỗ/)).toHaveFocus(),
    );
    expect(screen.getByLabelText(/Email đặt vé/)).toHaveValue(
      'guest@example.com',
    );
    expect(bookingMocks.lookupGuestBooking).not.toHaveBeenCalled();
  });

  it('shows a pending state and ignores repeated submits until the lookup settles', async () => {
    let resolveLookup: (value: LookupBookingSummary) => void = () => undefined;
    bookingMocks.lookupGuestBooking.mockReturnValue(
      new Promise<LookupBookingSummary>((resolve) => {
        resolveLookup = resolve;
      }),
    );

    const { router } = renderLookup();
    fillLookup(bookingCode, 'guest@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));

    expect(await screen.findByText('Đang tra cứu…')).toBeInTheDocument();
    fireEvent.submit(
      screen.getByRole('button', { name: /Đang tra cứu/ }).closest('form')!,
    );
    expect(bookingMocks.lookupGuestBooking).toHaveBeenCalledTimes(1);

    resolveLookup(lookupSummary);
    expect(
      await screen.findByRole('heading', { name: 'Thông tin vé hợp lệ' }),
    ).toBeInTheDocument();
    expect(bookingMocks.lookupGuestBooking).toHaveBeenCalledTimes(1);
    expect(router.state.location.search).toBe('');
    expect(router.state.location.hash).toBe('');
  });

  it('hides the previous result and shows an error when a later lookup fails', async () => {
    bookingMocks.lookupGuestBooking
      .mockResolvedValueOnce(lookupSummary)
      .mockRejectedValueOnce(new Error('Không tìm thấy thông tin vé phù hợp.'));

    renderLookup();
    fillLookup(bookingCode, 'guest@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));
    expect(
      await screen.findByRole('heading', { name: 'Thông tin vé hợp lệ' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tìm thấy thông tin vé phù hợp.',
    );
    expect(
      screen.queryByRole('heading', { name: 'Thông tin vé hợp lệ' }),
    ).toBeNull();
  });

  it('looks up a valid booking and renders the summary with a detail link', async () => {
    bookingMocks.lookupGuestBooking.mockResolvedValue(lookupSummary);

    const { router } = renderLookup();

    fireEvent.change(screen.getByLabelText(/Mã đặt chỗ/), {
      target: { value: `  ${bookingCode}  ` },
    });
    fireEvent.change(screen.getByLabelText(/Email đặt vé/), {
      target: { value: ' guest@example.com ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));

    await waitFor(() => {
      expect(bookingMocks.lookupGuestBooking).toHaveBeenCalledWith(
        bookingCode,
        'guest@example.com',
      );
    });
    expect(
      await screen.findByRole('heading', { name: 'Thông tin vé hợp lệ' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Interstellar')).toBeInTheDocument();
    expect(screen.getByText(/SkyCinema Nguyễn Trãi/)).toBeInTheDocument();
    expect(screen.getByText('A1, A2')).toBeInTheDocument();
    expect(screen.getByText(/150\.000/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Xem chi tiết vé & mã QR/ }),
    ).toHaveAttribute('href', `/bookings/${bookingId}`);
    expect(screen.getByText(/ng\*\*\*@example\.com/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/lookup');
    expect(router.state.location.search).toBe('');
    expect(router.state.location.hash).toBe('');
  });

  it('shows an error alert on failure and clears the state on reset', async () => {
    bookingMocks.lookupGuestBooking
      .mockRejectedValueOnce(new Error('Không tìm thấy thông tin vé phù hợp.'))
      .mockResolvedValueOnce(lookupSummary);

    renderLookup();

    fireEvent.change(screen.getByLabelText(/Mã đặt chỗ/), {
      target: { value: bookingCode },
    });
    fireEvent.change(screen.getByLabelText(/Email đặt vé/), {
      target: { value: 'guest@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tìm thấy thông tin vé phù hợp.',
    );

    fireEvent.click(screen.getByRole('button', { name: /Tra cứu vé/ }));

    expect(
      await screen.findByRole('heading', { name: 'Thông tin vé hợp lệ' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(bookingMocks.lookupGuestBooking).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu mã khác' }));

    expect(
      screen.queryByRole('heading', { name: 'Thông tin vé hợp lệ' }),
    ).toBeNull();
    expect(screen.getByLabelText(/Mã đặt chỗ/)).toHaveValue('');
    expect(screen.getByLabelText(/Email đặt vé/)).toHaveValue('');
  });
});
