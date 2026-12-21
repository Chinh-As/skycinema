// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@skycinema/contracts';
import { ToastProvider } from '../../apps/web/src/components/ui/toast';
import { AuthProvider } from '../../apps/web/src/features/auth/auth-context';
import {
  RequireAuth,
  RequireRole,
} from '../../apps/web/src/features/auth/components/route-guards';
import AdminUsersPage from '../../apps/web/src/features/auth/pages/admin-users-page';
import ForgotPasswordPage from '../../apps/web/src/features/auth/pages/forgot-password-page';
import LoginPage from '../../apps/web/src/features/auth/pages/login-page';
import ProfilePage from '../../apps/web/src/features/auth/pages/profile-page';
import ResetPasswordPage from '../../apps/web/src/features/auth/pages/reset-password-page';

const SAMPLE_CINEMA_ID = '00000000-0000-4000-8000-000000000401';

const SAMPLE_ADMIN: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'admin@skycinema.demo',
  fullName: 'Quản Trị Hệ Thống',
  phone: null,
  role: 'admin',
  status: 'active',
  cinemaIds: [],
  emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_MANAGER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'manager@skycinema.demo',
  fullName: 'Quản Lý Rạp',
  phone: '0901234567',
  role: 'manager',
  status: 'active',
  cinemaIds: [SAMPLE_CINEMA_ID],
  emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_CUSTOMER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000004',
  email: 'customer@skycinema.demo',
  fullName: 'Khách Hàng Mẫu',
  phone: '0909888777',
  role: 'customer',
  status: 'active',
  cinemaIds: [],
  emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_STAFF: AuthUser = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'staff@skycinema.demo',
  fullName: 'Nhân Viên Quầy',
  phone: null,
  role: 'staff',
  status: 'active',
  cinemaIds: [SAMPLE_CINEMA_ID],
  emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function LocationSpy() {
  const location = useLocation();
  return createElement(
    'div',
    { 'data-testid': 'location-display' },
    `${location.pathname}${location.search}`,
  );
}

function renderWithProviders(initialEntries: string[], routesNode: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        ToastProvider,
        null,
        createElement(
          AuthProvider,
          null,
          createElement(MemoryRouter, { initialEntries }, routesNode),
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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Auth Pages & Route Guards (Milestone 3)', () => {
  it('validates email and submits forgot-password request with generic feedback', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(
          { error: { code: 'UNAUTHORIZED', message: 'Guest' }, requestId: '1' },
          401,
        );
      }
      if (url.endsWith('/auth/forgot-password')) {
        return jsonResponse({
          data: {
            message:
              'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.',
          },
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      ['/forgot-password'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/forgot-password',
          element: createElement(ForgotPasswordPage),
        }),
      ),
    );

    const submit = screen.getByRole('button', {
      name: 'Gửi hướng dẫn đặt lại mật khẩu',
    });
    fireEvent.click(submit);
    expect(await screen.findByText('Vui lòng nhập email')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Email tài khoản'), {
      target: { value: 'customer@skycinema.demo' },
    });
    fireEvent.click(submit);

    expect(
      await screen.findByText(/Nếu email tồn tại trong hệ thống/i),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).endsWith('/auth/forgot-password'),
      ),
    ).toBe(true);
  });

  it('handles missing reset token, validates mismatch, and redirects to /login on reset', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(
          { error: { code: 'UNAUTHORIZED', message: 'Guest' }, requestId: '1' },
          401,
        );
      }
      if (url.endsWith('/auth/reset-password')) {
        return jsonResponse({
          data: {
            message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.',
          },
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      ['/reset-password'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/reset-password',
          element: createElement(ResetPasswordPage),
        }),
      ),
    );

    expect(
      await screen.findByText(/thiếu mã xác thực hoặc không hợp lệ/i),
    ).toBeTruthy();

    cleanup();
    renderWithProviders(
      ['/reset-password?token=valid_reset_token_0123456789'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/reset-password',
          element: createElement(ResetPasswordPage),
        }),
        createElement(Route, {
          path: '/login',
          element: createElement(LocationSpy),
        }),
      ),
    );

    fireEvent.change(screen.getByLabelText('Mật khẩu mới'), {
      target: { value: 'NewPassword1!' },
    });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu mới'), {
      target: { value: 'Mismatch1!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }));
    expect(
      await screen.findByText('Mật khẩu xác nhận không khớp'),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu mới'), {
      target: { value: 'NewPassword1!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }));

    expect(await screen.findByTestId('location-display')).toHaveProperty(
      'textContent',
      '/login',
    );
  });

  it('redirects unauthenticated users with returnTo and blocks unauthorized roles', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          { error: { code: 'UNAUTHORIZED', message: 'Guest' }, requestId: '1' },
          401,
        ),
      ),
    );

    renderWithProviders(
      ['/profile?tab=info'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/profile',
          element: createElement(
            RequireAuth,
            null,
            createElement('div', null, 'Secret Profile'),
          ),
        }),
        createElement(Route, {
          path: '/login',
          element: createElement(LocationSpy),
        }),
      ),
    );

    const redirected = await screen.findByTestId('location-display');
    expect(redirected.textContent).toBe(
      '/login?returnTo=%2Fprofile%3Ftab%3Dinfo',
    );

    cleanup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          data: {
            accessToken: 'customer-token',
            expiresInSeconds: 900,
            user: SAMPLE_CUSTOMER,
          },
        }),
      ),
    );

    renderWithProviders(
      ['/admin/users'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/admin/users',
          element: createElement(
            RequireRole,
            { allowedRoles: ['admin', 'manager'] },
            createElement('div', null, 'Admin Users Secret'),
          ),
        }),
      ),
    );

    expect(
      await screen.findByText('Bạn không có quyền truy cập trang này'),
    ).toBeTruthy();
    expect(screen.queryByText('Admin Users Secret')).toBeNull();
  });

  it('renders ProfilePage for authenticated customer and saves profile changes', async () => {
    let customer = { ...SAMPLE_CUSTOMER };
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({
            data: {
              accessToken: 'customer-token',
              expiresInSeconds: 900,
              user: customer,
            },
          });
        }
        if (url.endsWith('/users/me/oauth-accounts')) {
          return jsonResponse({
            data: {
              accounts: [
                {
                  id: '00000000-0000-4000-8000-000000000777',
                  provider: 'google',
                  providerEmail: 'customer.gmail@gmail.com',
                  linkedAt: '2026-12-21T00:00:00.000Z',
                },
              ],
              hasPassword: true,
              googleEnabled: true,
            },
          });
        }
        if (
          url.endsWith('/users/me/oauth-accounts/google') &&
          init?.method === 'DELETE'
        ) {
          return jsonResponse({
            data: { message: 'Đã hủy liên kết tài khoản Google' },
          });
        }
        if (url.endsWith('/users/me') && init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fullName: string;
            phone: string | null;
          };
          customer = {
            ...customer,
            fullName: body.fullName,
            phone: body.phone,
          };
          return jsonResponse({ data: customer });
        }
        return jsonResponse({}, 404);
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      ['/profile'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/profile',
          element: createElement(ProfilePage),
        }),
      ),
    );

    expect(
      await screen.findByRole('heading', { name: 'Khách Hàng Mẫu' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Vé của tôi' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Họ và tên'), {
      target: { value: 'Nguyễn Văn Đã Sửa' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin' }));

    expect(
      await screen.findByRole('heading', { name: 'Nguyễn Văn Đã Sửa' }),
    ).toBeTruthy();
    expect(await screen.findByText('customer.gmail@gmail.com')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Hủy liên kết Google' }),
    ).toBeTruthy();
  });

  it('enables Google login link when provider is enabled and displays oauthError banner', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse(
            {
              error: { code: 'UNAUTHORIZED', message: 'Guest' },
              requestId: '1',
            },
            401,
          );
        }
        if (url.endsWith('/auth/providers')) {
          return jsonResponse({ data: { google: true } });
        }
        return jsonResponse({}, 404);
      }),
    );

    renderWithProviders(
      ['/login?oauthError=oauth_link_required&returnTo=%2Fprofile'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/login',
          element: createElement(LoginPage),
        }),
      ),
    );

    expect(
      await screen.findByText(
        'Email này đã được đăng ký tài khoản SkyCinema. Vui lòng đăng nhập bằng tài khoản hiện có rồi liên kết Google trong trang Hồ sơ cá nhân.',
      ),
    ).toBeTruthy();
    const googleLink = (await screen.findByRole('link', {
      name: 'Đăng nhập với Google',
    })) as HTMLAnchorElement;
    expect(googleLink.getAttribute('href')).toContain(
      '/auth/google?returnTo=%2Fprofile',
    );
  });

  it('renders AdminUsersPage for admin/manager and supports create and lock dialogs', async () => {
    let usersList: AuthUser[] = [SAMPLE_ADMIN, SAMPLE_STAFF];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({
            data: {
              accessToken: 'admin-token',
              expiresInSeconds: 900,
              user: SAMPLE_ADMIN,
            },
          });
        }
        if (url.includes('/cinemas?limit=100')) {
          return jsonResponse({
            data: [{ id: SAMPLE_CINEMA_ID, name: 'SkyCinema Nguyễn Trãi' }],
          });
        }
        if (url.includes('/admin/users') && init?.method === 'GET') {
          return jsonResponse({
            data: usersList,
            meta: { page: 1, limit: 20, total: usersList.length },
          });
        }
        if (url.endsWith('/admin/users') && init?.method === 'POST') {
          const payload = JSON.parse(String(init.body)) as {
            email: string;
            fullName: string;
            role: AuthUser['role'];
            cinemaIds: string[];
          };
          const created: AuthUser = {
            id: '00000000-0000-4000-8000-000000000099',
            email: payload.email,
            fullName: payload.fullName,
            phone: null,
            role: payload.role,
            status: 'active',
            cinemaIds: payload.cinemaIds,
            emailVerifiedAt: '2026-12-17T00:00:00.000Z',
            createdAt: '2026-12-17T00:00:00.000Z',
          };
          usersList = [created, ...usersList];
          return jsonResponse({ data: created }, 201);
        }
        if (url.endsWith(`/admin/users/${SAMPLE_STAFF.id}/status`)) {
          usersList = usersList.map((u) =>
            u.id === SAMPLE_STAFF.id ? { ...u, status: 'locked' } : u,
          );
          return jsonResponse({ data: { ...SAMPLE_STAFF, status: 'locked' } });
        }
        return jsonResponse({}, 404);
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      ['/admin/users'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/admin/users',
          element: createElement(AdminUsersPage),
        }),
      ),
    );

    expect(await screen.findByText('Nhân Viên Quầy')).toBeTruthy();

    // Open Create dialog and create a staff user
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tài khoản' }));
    const createDialog = screen.getByRole('dialog', {
      name: 'Thêm tài khoản mới',
    });
    fireEvent.change(within(createDialog).getByLabelText('Email'), {
      target: { value: 'newstaff@skycinema.demo' },
    });
    fireEvent.change(within(createDialog).getByLabelText('Họ và tên'), {
      target: { value: 'Nhân Viên Mới' },
    });
    fireEvent.change(within(createDialog).getByLabelText('Mật khẩu khởi tạo'), {
      target: { value: 'Password1!' },
    });
    fireEvent.click(
      within(createDialog).getByRole('button', { name: 'Tạo tài khoản' }),
    );

    await waitFor(() => expect(screen.getByText('Nhân Viên Mới')).toBeTruthy());

    // Open Lock dialog for staff user
    const lockButtons = screen.getAllByRole('button', { name: 'Khóa' });
    fireEvent.click(lockButtons[lockButtons.length - 1]);
    const lockDialog = screen.getByRole('dialog', { name: 'Khóa tài khoản' });
    fireEvent.click(
      within(lockDialog).getByRole('button', { name: 'Xác nhận khóa' }),
    );

    await waitFor(() => expect(screen.getByText('Đã khóa')).toBeTruthy());

    // Verify Manager view locks role filter to staff and renders scope notice
    cleanup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({
            data: {
              accessToken: 'manager-token',
              expiresInSeconds: 900,
              user: SAMPLE_MANAGER,
            },
          });
        }
        if (url.includes('/admin/users')) {
          return jsonResponse({
            data: [SAMPLE_STAFF],
            meta: { page: 1, limit: 20, total: 1 },
          });
        }
        return jsonResponse({ data: [] });
      }),
    );

    renderWithProviders(
      ['/admin/users'],
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/admin/users',
          element: createElement(AdminUsersPage),
        }),
      ),
    );

    expect(
      await screen.findByText(/chỉ được xem, tạo và điều chỉnh tài khoản/i),
    ).toBeTruthy();
    const roleSelect = screen.getByLabelText(
      'Lọc theo vai trò',
    ) as HTMLSelectElement;
    expect(roleSelect.disabled).toBe(true);
    expect(roleSelect.value).toBe('staff');
  });
});
