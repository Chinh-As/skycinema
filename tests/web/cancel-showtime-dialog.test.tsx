// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ScheduleItem } from '@skycinema/contracts';
const mocks = vi.hoisted(() => ({
  cancelPreview: vi.fn(),
  cancel: vi.fn(),
  toast: vi.fn(),
}));
vi.mock(
  '../../apps/web/src/features/cinemas/admin/cinema-admin-layout',
  () => ({
    useCinemaAdmin: () => ({
      schedule: { cancelPreview: mocks.cancelPreview, cancel: mocks.cancel },
      queryKey: ['cinemas-admin'],
    }),
  }),
);
vi.mock('../../apps/web/src/components/ui/toast-context', () => ({
  useToast: () => ({ toast: mocks.toast }),
}));
import { CancelShowtimeDialog } from '../../apps/web/src/features/cinemas/admin/cancel-showtime-dialog';
const item = {
  id: 'show-1',
  movieTitle: 'Phim thử',
  cinemaName: 'Rạp thử',
  roomName: 'Phòng 1',
  startsAtIso: '2026-12-27T12:00:00Z',
} as ScheduleItem;
describe('Incident cancellation confirmation', () => {
  beforeEach(() => {
    mocks.cancelPreview.mockResolvedValue({
      bookingCount: 2,
      checkedInTickets: 1,
      refundAmountVnd: 150000,
    });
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
  function mount() {
    const close = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CancelShowtimeDialog item={item} close={close} />
      </QueryClientProvider>,
    );
    return close;
  }
  it('requires both a meaningful reason and explicit confirmation before sending', async () => {
    mocks.cancel.mockResolvedValue({
      data: { cancelledBookings: 2, releasedHolds: 1, refundJobs: 1 },
    });
    const close = mount(),
      button = screen.getByRole('button', { name: 'Xác nhận hủy suất' });
    expect(await screen.findByText(/1 vé đã soát/)).toBeVisible();
    expect(screen.getByText(/2 đơn bị ảnh hưởng/)).toHaveTextContent(
      /150\.000/,
    );
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Lý do sự cố'), {
      target: { value: 'Máy chiếu không hoạt động' },
    });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(button);
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(mocks.cancel).toHaveBeenCalledWith(
      'show-1',
      'Máy chiếu không hoạt động',
    );
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Đã hủy suất chiếu' }),
    );
  });
  it('keeps the reason and dialog visible on a failed cancellation request', async () => {
    mocks.cancel.mockRejectedValue(new Error('Không có quyền tại rạp này'));
    const close = mount();
    await screen.findByText(/1 vé đã soát/);
    fireEvent.change(screen.getByLabelText('Lý do sự cố'), {
      target: { value: 'Máy chiếu không hoạt động' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy suất' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không có quyền tại rạp này',
    );
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Lý do sự cố')).toHaveValue(
      'Máy chiếu không hoạt động',
    );
  });
});
