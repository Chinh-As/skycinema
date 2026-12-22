// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { UserRole } from '@skycinema/contracts';

const mockUseAuth = vi.fn();
vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => mockUseAuth(),
}));

import { RequireRole } from '../../apps/web/src/features/auth/require-role';

function renderWithRouter(roles: UserRole[], initialEntry = '/admin/users') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<div>Trang đăng nhập</div>} />
        <Route
          path="/admin/users"
          element={
            <RequireRole roles={roles}>
              <div>Nội dung quản trị</div>
            </RequireRole>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RequireRole guard', () => {
  afterEach(() => {
    cleanup();
    mockUseAuth.mockReset();
  });

  it('shows loading state while auth session is bootstrapping', () => {
    mockUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: true,
    });
    renderWithRouter(['admin']);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đang kiểm tra phiên đăng nhập',
    );
    expect(screen.queryByText('Nội dung quản trị')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users to /login with redirect query', () => {
    mockUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    });
    renderWithRouter(['admin'], '/admin/users?page=2');
    expect(screen.getByText('Trang đăng nhập')).toBeInTheDocument();
    expect(screen.queryByText('Nội dung quản trị')).not.toBeInTheDocument();
  });

  it('renders Vietnamese 403 view without mounting children for disallowed roles', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', role: 'customer', fullName: 'Khách A' },
      isAuthenticated: true,
      isLoading: false,
    });
    renderWithRouter(['admin', 'manager']);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Bạn không có quyền xem trang này',
    );
    expect(screen.queryByText('Nội dung quản trị')).not.toBeInTheDocument();
  });

  it('renders children when user role is permitted', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u2', role: 'admin', fullName: 'Quản trị A' },
      isAuthenticated: true,
      isLoading: false,
    });
    renderWithRouter(['admin']);
    expect(screen.getByText('Nội dung quản trị')).toBeInTheDocument();
  });
});
