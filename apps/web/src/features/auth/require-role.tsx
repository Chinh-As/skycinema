import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import type { UserRole } from '@skycinema/contracts';
import { Button } from '../../components/ui/button';
import { useAuth } from './auth-context';

export interface RequireRoleProps {
  roles: readonly UserRole[];
  children?: ReactNode;
}

export function ForbiddenView() {
  return (
    <section
      role="alert"
      aria-labelledby="forbidden-heading"
      className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-card border border-border bg-card px-6 py-12 text-center shadow-card"
    >
      <div className="flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <ShieldAlert aria-hidden="true" className="size-7" />
      </div>
      <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        403 · Không có quyền truy cập
      </p>
      <h1
        id="forbidden-heading"
        className="font-display text-3xl font-semibold text-foreground"
      >
        Bạn không có quyền xem trang này
      </h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Tài khoản hiện tại không đủ vai trò để truy cập khu vực này. Vui lòng
        liên hệ quản trị viên nếu bạn cho rằng đây là nhầm lẫn.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Button asChild>
          <Link to="/">Về trang chủ</Link>
        </Button>
      </div>
    </section>
  );
}

export function RequireRole({ roles, children }: RequireRoleProps) {
  const { user, isAuthenticated, isLoading } = useAuth() as ReturnType<
    typeof useAuth
  > & { isLoading?: boolean };
  const location = useLocation();

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[40vh] items-center justify-center p-8 text-sm text-muted-foreground"
      >
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    const redirect = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(redirect)}`}
        replace
      />
    );
  }

  if (!roles.includes(user.role)) {
    return <ForbiddenView />;
  }

  return children ? <>{children}</> : <Outlet />;
}
