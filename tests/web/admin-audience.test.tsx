// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AudienceTicket, StaffShowtimeOption } from '@skycinema/contracts';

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
  {
    ticketCode: 'SKC-TICKET-002',
    bookingCode: 'SKC-BOOK-002',
    customerName: 'Trần T. B',
    seatCodes: ['E6'],
    ticketStatus: 'used',
    checkInStatus: 'checked_in',
    checkedInAtIso: '2026-12-25T11:30:00.000Z',
  },
];

const fetchStaffShowtimes = vi.fn(async () => mockShowtimes);
const fetchShowtimeAudience = vi.fn(async () => mockAudience);

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ accessToken: 'staff-token' }),
}));

vi.mock('../../apps/web/src/features/bookings/bookings-api', () => ({
  fetchStaffShowtimes: (...args: unknown[]) =>
    fetchStaffShowtimes(...(args as [])),
  fetchShowtimeAudience: (...args: unknown[]) =>
    fetchShowtimeAudience(...(args as [])),
}));

import AdminAudiencePage from '../../apps/web/src/features/bookings/pages/admin-audience-page';

function renderAudiencePage(showtimeId = 'st-01') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[`/admin/showtimes/${showtimeId}/audience`]}
      >
        <Routes>
          <Route
            path="/admin/showtimes/:showtimeId/audience"
            element={<AdminAudiencePage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminAudiencePage (T046)', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders privacy-safe audience rows without email or phone columns', async () => {
    renderAudiencePage();

    expect(await screen.findAllByText('SKC-TICKET-001')).not.toHaveLength(0);
    expect(screen.getAllByText('SKC-TICKET-002').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Nguyễn V\. A/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Trần T\. B/).length).toBeGreaterThan(0);

    expect(screen.queryByRole('columnheader', { name: /email/i })).toBeNull();
    expect(
      screen.queryByRole('columnheader', { name: /số điện thoại|phone/i }),
    ).toBeNull();
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('filters audience rows by search text and check-in status', async () => {
    renderAudiencePage();

    await screen.findAllByText('SKC-TICKET-001');

    fireEvent.change(screen.getByLabelText('Trạng thái soát vé'), {
      target: { value: 'CHECKED_IN' },
    });
    expect(screen.queryByText('SKC-TICKET-001')).toBeNull();
    expect(screen.getAllByText('SKC-TICKET-002').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Trạng thái soát vé'), {
      target: { value: 'ALL' },
    });
    fireEvent.change(
      screen.getByLabelText('Tìm mã vé, mã đơn, ghế hoặc khách'),
      { target: { value: 'E5' } },
    );
    expect(screen.getAllByText('SKC-TICKET-001').length).toBeGreaterThan(0);
    expect(screen.queryByText('SKC-TICKET-002')).toBeNull();
  });

  it('renders an error empty state when loading audience fails', async () => {
    fetchShowtimeAudience.mockRejectedValueOnce(new Error('network down'));
    renderAudiencePage();

    expect(
      await screen.findByText('Không thể tải danh sách khán giả'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('renders error state instead of 404 when fetchStaffShowtimes rejects', async () => {
    fetchStaffShowtimes
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(mockShowtimes);

    renderAudiencePage();

    expect(
      await screen.findByText('Không thể tải danh sách khán giả'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Không tìm thấy suất chiếu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(
      (await screen.findAllByText('SKC-TICKET-001')).length,
    ).toBeGreaterThan(0);
  });
});
