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
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AudienceTicket,
  CheckInResponse,
  StaffShowtimeOption,
  TicketValidationResponse,
} from '@skycinema/contracts';

const mockShowtimes: StaffShowtimeOption[] = [
  {
    showtimeId: 'st-01',
    cinemaId: 'cinema-01',
    cinemaName: 'SkyCinema Nguyễn Trãi',
    roomName: 'Phòng 1',
    movieTitle: 'Interstellar',
    startsAtIso: '2026-12-25T12:00:00.000Z',
  },
];

const mockAudience: AudienceTicket[] = [
  {
    ticketCode: 'SKC-TICKET-001',
    bookingCode: 'SKC-BOOK-001',
    customerName: 'Nguyễn V. A',
    seatCodes: ['E5'],
    ticketStatus: 'valid',
    checkInStatus: 'not_checked_in',
    checkedInAtIso: null,
  },
];

const fetchStaffShowtimes = vi.fn(async () => mockShowtimes);
const fetchShowtimeAudience = vi.fn(async () => mockAudience);
const validateStaffTicket =
  vi.fn<
    (
      showtimeId: string,
      ticketCode: string,
      options?: unknown,
    ) => Promise<TicketValidationResponse['data']>
  >();
const confirmStaffCheckIn =
  vi.fn<
    (
      showtimeId: string,
      ticketCode: string,
      options?: unknown,
    ) => Promise<CheckInResponse['data']>
  >();
const decodeFromVideoDevice = vi.fn();
const toast = vi.fn();

vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class {
    decodeFromVideoDevice = decodeFromVideoDevice;
  },
}));

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ accessToken: 'staff-token' }),
}));

vi.mock('../../apps/web/src/components/ui/toast-context', () => ({
  useToast: () => ({ toast }),
}));

vi.mock('../../apps/web/src/features/bookings/bookings-api', () => ({
  fetchStaffShowtimes: (...args: unknown[]) =>
    fetchStaffShowtimes(...(args as [])),
  fetchShowtimeAudience: (...args: unknown[]) =>
    fetchShowtimeAudience(...(args as [])),
  validateStaffTicket: (
    showtimeId: string,
    ticketCode: string,
    options?: unknown,
  ) => validateStaffTicket(showtimeId, ticketCode, options),
  confirmStaffCheckIn: (
    showtimeId: string,
    ticketCode: string,
    options?: unknown,
  ) => confirmStaffCheckIn(showtimeId, ticketCode, options),
}));

import AdminCheckInPage from '../../apps/web/src/features/bookings/pages/admin-checkin-page';
import { TicketQrScanner } from '../../apps/web/src/features/bookings/components/ticket-qr-scanner';

function renderCheckInPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AdminCheckInPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminCheckInPage & TicketQrScanner (T046)', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('validates without mutating and only checks in after explicit confirmation', async () => {
    validateStaffTicket.mockResolvedValueOnce({
      valid: true,
      ticket: mockAudience[0],
    });
    confirmStaffCheckIn.mockResolvedValueOnce({
      ticketCode: 'SKC-TICKET-001',
      bookingCode: 'SKC-BOOK-001',
      seatCodes: ['E5'],
      checkedInAtIso: '2026-12-25T11:45:00.000Z',
      ticketStatus: 'used',
    });

    renderCheckInPage();

    await waitFor(() => expect(fetchStaffShowtimes).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText(/Mã vé/), {
      target: { value: 'SKC-TICKET-001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra vé' }));

    expect(
      await screen.findByText('Vé hợp lệ, sẵn sàng check-in'),
    ).toBeInTheDocument();
    expect(confirmStaffCheckIn).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận check-in/ }));
    await waitFor(() =>
      expect(confirmStaffCheckIn).toHaveBeenCalledWith(
        'st-01',
        'SKC-TICKET-001',
        { accessToken: 'staff-token' },
      ),
    );
    expect(
      await screen.findByText(/Check-in thành công cho vé SKC-TICKET-001/),
    ).toBeInTheDocument();
  });

  it.each([
    ['ALREADY_USED', 'Vé này đã được check-in.'],
    ['TICKET_VOIDED', 'Vé đã bị vô hiệu hóa.'],
    ['WRONG_SHOWTIME', 'Vé không thuộc suất chiếu đang soát.'],
    ['WRONG_CINEMA', 'Vé không thuộc cụm rạp đang soát.'],
    ['PAYMENT_NOT_CONFIRMED', 'Đơn chưa được xác nhận thanh toán.'],
  ] as const)(
    'shows distinct rejection message for %s and locks confirmation',
    async (reasonCode, message) => {
      validateStaffTicket.mockResolvedValueOnce({
        valid: false,
        reasonCode,
        ticket: null,
      });

      renderCheckInPage();
      await waitFor(() => expect(fetchStaffShowtimes).toHaveBeenCalled());

      fireEvent.change(screen.getByLabelText(/Mã vé/), {
        target: { value: 'SKC-BAD' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra vé' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByRole('button', { name: /bị khóa/ })).toBeDisabled();
      expect(confirmStaffCheckIn).not.toHaveBeenCalled();
    },
  );

  it('stops camera controls on unmount and reports decoder failures with manual fallback guidance', async () => {
    const stop = vi.fn();
    decodeFromVideoDevice.mockResolvedValueOnce({ stop });
    const onTicketCode = vi.fn();
    const { unmount } = render(
      <TicketQrScanner onTicketCode={onTicketCode} onClose={vi.fn()} />,
    );

    expect(
      await screen.findByText('Đưa mã QR của vé vào khung hình.'),
    ).toBeInTheDocument();
    unmount();
    expect(stop).toHaveBeenCalled();

    decodeFromVideoDevice.mockRejectedValueOnce(new Error('Permission denied'));
    render(<TicketQrScanner onTicketCode={onTicketCode} onClose={vi.fn()} />);
    expect(
      await screen.findByText(
        'Không thể mở camera. Kiểm tra quyền truy cập hoặc nhập mã vé thủ công.',
      ),
    ).toBeInTheDocument();
  });

  it('rejects non-ticket QR payloads and decodes valid ticketCode JSON once', async () => {
    const stop = vi.fn();
    const onTicketCode = vi.fn();
    decodeFromVideoDevice.mockImplementationOnce(
      async (
        _deviceId: unknown,
        _video: unknown,
        callback: (
          result: { getText: () => string } | undefined,
          error: unknown,
          controls: { stop: () => void },
        ) => void,
      ) => {
        callback({ getText: () => 'not-json' }, null, { stop });
        callback(
          { getText: () => JSON.stringify({ ticketCode: 'SKC-QR-123' }) },
          null,
          { stop },
        );
        return { stop };
      },
    );

    render(<TicketQrScanner onTicketCode={onTicketCode} onClose={vi.fn()} />);

    await waitFor(() =>
      expect(onTicketCode).toHaveBeenCalledWith('SKC-QR-123'),
    );
    expect(stop).toHaveBeenCalled();
  });

  it('submits ticket validation on form submit and logs rejections from QR scan', async () => {
    validateStaffTicket.mockResolvedValueOnce({
      valid: false,
      reasonCode: 'TICKET_VOIDED',
      ticket: null,
    });
    renderCheckInPage();
    await waitFor(() => expect(fetchStaffShowtimes).toHaveBeenCalled());

    const input = screen.getByLabelText(/Mã vé/);
    fireEvent.change(input, { target: { value: 'SKC-ENTER-1' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Vé đã bị vô hiệu hóa.',
    );
    expect(
      screen.getByText('SKC-ENTER-1: Vé đã bị vô hiệu hóa.'),
    ).toBeInTheDocument();

    decodeFromVideoDevice.mockImplementationOnce(
      async (
        _deviceId: unknown,
        _video: unknown,
        callback: (
          result: { getText: () => string } | undefined,
          error: unknown,
          controls: { stop: () => void },
        ) => void,
      ) => {
        callback(
          { getText: () => JSON.stringify({ ticketCode: 'SKC-QR-BAD' }) },
          null,
          { stop: vi.fn() },
        );
        return { stop: vi.fn() };
      },
    );
    validateStaffTicket.mockResolvedValueOnce({
      valid: false,
      reasonCode: 'ALREADY_USED',
      ticket: null,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Bật camera quét QR' }));
    expect(
      await screen.findByText('SKC-QR-BAD: Vé này đã được check-in.'),
    ).toBeInTheDocument();
  });

  it('renders an error state when fetchStaffShowtimes rejects and retries cleanly', async () => {
    fetchStaffShowtimes
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(mockShowtimes);

    renderCheckInPage();

    expect(
      await screen.findByText('Không thể tải dữ liệu suất chiếu'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Đang tải thống kê suất chiếu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(fetchStaffShowtimes).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByLabelText(/Suất chiếu đang vận hành/),
    ).toBeInTheDocument();
  });

  it('does not restart the QR camera stream while typing in the ticket code input', async () => {
    decodeFromVideoDevice.mockResolvedValue({ stop: vi.fn() });

    renderCheckInPage();
    await waitFor(() => expect(fetchStaffShowtimes).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Bật camera quét QR' }));
    expect(
      await screen.findByText('Đưa mã QR của vé vào khung hình.'),
    ).toBeInTheDocument();
    expect(decodeFromVideoDevice).toHaveBeenCalledTimes(1);

    const input = screen.getByLabelText(/Mã vé/);
    fireEvent.change(input, { target: { value: 'S' } });
    fireEvent.change(input, { target: { value: 'SK' } });
    fireEvent.change(input, { target: { value: 'SKC-999' } });

    expect(decodeFromVideoDevice).toHaveBeenCalledTimes(1);
  });

  it('stops every MediaStream track on video.srcObject when TicketQrScanner unmounts', async () => {
    const trackStop = vi.fn();
    class MockMediaStream {
      getTracks() {
        return [{ stop: trackStop }];
      }
    }
    vi.stubGlobal('MediaStream', MockMediaStream);
    const stream = new MockMediaStream();
    decodeFromVideoDevice.mockImplementationOnce(
      async (_deviceId: unknown, video: HTMLVideoElement) => {
        Object.defineProperty(video, 'srcObject', {
          configurable: true,
          writable: true,
          value: stream,
        });
        return { stop: vi.fn() };
      },
    );

    const { unmount } = render(
      <TicketQrScanner onTicketCode={vi.fn()} onClose={vi.fn()} />,
    );
    expect(
      await screen.findByText('Đưa mã QR của vé vào khung hình.'),
    ).toBeInTheDocument();

    unmount();
    expect(trackStop).toHaveBeenCalledTimes(1);
  });
});
