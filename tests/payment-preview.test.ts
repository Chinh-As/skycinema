// @vitest-environment jsdom
import { createElement } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PaymentPreviewLayout from '../apps/web/src/features/payments/payment-preview-layout';
import PaymentPage from '../apps/web/src/features/payments/pages/payment-page';
import PaymentResultPage from '../apps/web/src/features/payments/pages/payment-result-page';
import {
  completePreview,
  createPreview,
  formatCountdown,
  isPaymentPreviewEnabled,
  normalizePreview,
  PREVIEW_BOOKING_REF,
  PREVIEW_STORAGE_KEY,
  readPreview,
} from '../apps/web/src/features/payments/demo-payment';

function mount(path = '/payments', previewEnabled?: boolean) {
  return render(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        Routes,
        null,
        createElement(
          Route,
          {
            path: '/payments',
            element: createElement(PaymentPreviewLayout, {
              ...(previewEnabled === undefined ? {} : { previewEnabled }),
            }),
          },
          createElement(Route, {
            index: true,
            element: createElement(PaymentPage),
          }),
          createElement(Route, {
            path: 'result',
            element: createElement(PaymentResultPage),
          }),
        ),
      ),
    ),
  );
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Preview must not call an API');
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Payment preview state boundaries', () => {
  it('gates preview mode on dev builds or explicit VITE_ENABLE_PREVIEW', () => {
    expect(isPaymentPreviewEnabled({ DEV: false })).toBe(false);
    expect(
      isPaymentPreviewEnabled({ DEV: false, VITE_ENABLE_PREVIEW: 'false' }),
    ).toBe(false);
    expect(isPaymentPreviewEnabled({ DEV: true })).toBe(true);
    expect(
      isPaymentPreviewEnabled({ DEV: false, VITE_ENABLE_PREVIEW: 'true' }),
    ).toBe(true);
  });
  it('expires exactly at the deadline and cannot subsequently succeed', () => {
    const initial = createPreview(1000);
    expect(normalizePreview(initial, initial.expiresAt - 1).status).toBe(
      'pending',
    );
    expect(
      completePreview(initial, 'succeeded', initial.expiresAt).status,
    ).toBe('expired');
    expect(formatCountdown(initial.expiresAt, initial.expiresAt + 1)).toBe(
      '00:00',
    );
  });
  it('keeps final outcomes immutable outside explicit preview controls', () => {
    const succeeded = completePreview(createPreview(1000), 'succeeded', 1001);
    expect(completePreview(succeeded, 'failed', 1002).status).toBe('succeeded');
  });
  it('rejects corrupt storage, unrelated booking and unrecognized status', () => {
    for (const raw of [
      'broken',
      JSON.stringify({ ...createPreview(), status: 'refunded' }),
      JSON.stringify({ ...createPreview(), bookingRef: 'REAL-BOOKING' }),
    ]) {
      expect(readPreview({ getItem: () => raw })).toBeNull();
    }
  });
});

describe('Payment preview screens', () => {
  it.each([
    '/payments',
    `/payments?bookingRef=${PREVIEW_BOOKING_REF}`,
    `/payments/result?bookingRef=${PREVIEW_BOOKING_REF}`,
  ])(
    'renders missing-booking state instead of preview controls at %s when preview is disabled',
    (path) => {
      mount(path, false);
      expect(
        screen.getByRole('heading', {
          name: 'Không tìm thấy phiên thanh toán',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('link', { name: 'Tra cứu vé' }).getAttribute('href'),
      ).toBe('/lookup');
      expect(
        screen.getByRole('link', { name: 'Về trang chủ' }).getAttribute('href'),
      ).toBe('/');
      expect(screen.queryByText('Bản xem trước · Dữ liệu mẫu')).toBeNull();
      expect(
        screen.queryByRole('button', {
          name: 'Mô phỏng thanh toán thành công',
        }),
      ).toBeNull();
      expect(sessionStorage.getItem(PREVIEW_STORAGE_KEY)).toBeNull();
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it('closing confirmation leaves the pending preview untouched', () => {
    mount();
    fireEvent.click(
      screen.getByRole('button', { name: 'Mô phỏng thanh toán thành công' }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Đóng',
        exact: true,
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(readPreview(sessionStorage)?.status).toBe('pending');
  });

  it('shows sample scope, amount and pending timer without network calls', () => {
    mount();
    expect(screen.getByText('Bản xem trước · Dữ liệu mẫu')).toBeTruthy();
    expect(screen.getByLabelText('Thời gian còn lại').textContent).toBe(
      '05:00',
    );
    expect(
      screen
        .getByRole('button', { name: 'Mô phỏng thanh toán thành công' })
        .hasAttribute('disabled'),
    ).toBe(false);
    expect(screen.getAllByText(/305[.]000/).length).toBeGreaterThan(0);
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(['thành công', 'thất bại'])(
    'confirms a %s outcome and retains it after remount',
    (outcome) => {
      mount();
      fireEvent.click(
        screen.getByRole('button', { name: `Mô phỏng thanh toán ${outcome}` }),
      );
      const dialog = screen.getByRole('dialog');
      expect(readPreview(sessionStorage)?.status).toBe('pending');
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Xác nhận kết quả mẫu' }),
      );
      expect(
        screen.getByRole('heading', { name: `Thanh toán mô phỏng ${outcome}` }),
      ).toBeTruthy();
      expect(fetch).not.toHaveBeenCalled();
      cleanup();
      mount(`/payments/result?bookingRef=${PREVIEW_BOOKING_REF}`);
      expect(
        screen.getByRole('heading', { name: `Thanh toán mô phỏng ${outcome}` }),
      ).toBeTruthy();
    },
  );
  it('never creates a successful result from URL parameters', () => {
    mount(
      `/payments/result?bookingRef=${PREVIEW_BOOKING_REF}&status=succeeded&amountVnd=1`,
    );
    expect(
      screen.getByRole('heading', { name: 'Chưa có kết quả thanh toán mẫu' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', { name: 'Thanh toán mô phỏng thành công' }),
    ).toBeNull();
  });
  it('expires a pending screen and disables both completion actions', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
    sessionStorage.setItem(
      PREVIEW_STORAGE_KEY,
      JSON.stringify({ ...createPreview(), expiresAt: Date.now() + 1000 }),
    );
    mount();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(
      screen
        .getByRole('button', { name: 'Mô phỏng thanh toán thành công' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen
        .getByRole('button', { name: 'Mô phỏng thanh toán thất bại' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(readPreview(sessionStorage)?.status).toBe('expired');
    fireEvent.click(
      screen.getByRole('button', { name: 'Bắt đầu lượt mô phỏng mới' }),
    );
    expect(screen.getByLabelText('Thời gian còn lại').textContent).toBe(
      '05:00',
    );
  });
  it('does not show a cached successful result for an unrelated booking', () => {
    sessionStorage.setItem(
      PREVIEW_STORAGE_KEY,
      JSON.stringify(createPreview(Date.now(), 'succeeded')),
    );
    mount('/payments/result?bookingRef=OTHER-BOOKING');
    expect(
      screen.getByRole('heading', { name: 'Không tìm thấy đơn mẫu' }),
    ).toBeTruthy();
    expect(screen.queryByText('Mùa Hoa Đá')).toBeNull();
  });
  it('keeps navigation usable when session storage cannot be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked');
    });
    mount();
    expect(
      screen.getByText(/Trình duyệt không lưu được phiên mẫu/),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Mô phỏng thanh toán thành công' }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Xác nhận kết quả mẫu',
      }),
    );
    expect(
      screen.getByRole('heading', { name: 'Thanh toán mô phỏng thành công' }),
    ).toBeTruthy();
  });
});
