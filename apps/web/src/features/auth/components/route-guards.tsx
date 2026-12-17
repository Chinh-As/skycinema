import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import type { UserRole } from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Skeleton } from '../../../components/ui/skeleton';
import { useAuth } from '../auth-context';
import { ROLE_LABELS } from '../labels';

function AuthGuardLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-md flex-col gap-3 px-4 py-16"
    >
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-24 w-full rounded-panel" />
      <p className="text-sm text-muted-foreground">
        Đang kiểm tra phiên đăng nhập…
      </p>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const location = useLocation();

  if (isBootstrapping) {
    return <AuthGuardLoading />;
  }

  if (!isAuthenticated) {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?returnTo=${returnTo}`} replace />;
  }

  return <>{children}</>;
}

export function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { user, isAuthenticated, isBootstrapping } = useAuth();
  const location = useLocation();

  if (isBootstrapping) {
    return <AuthGuardLoading />;
  }

  if (!isAuthenticated || !user) {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?returnTo=${returnTo}`} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const requiredText = allowedRoles
      .map((role) => ROLE_LABELS[role])
      .join(', ');
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <EmptyState
          variant="error"
          headingLevel={1}
          title="Bạn không có quyền truy cập trang này"
          description={`Tài khoản hiện tại (${ROLE_LABELS[user.role]}) không thuộc nhóm vai trò được phép (${requiredText}).`}
          action={
            <>
              <Button asChild variant="secondary">
                <Link to="/profile">Về hồ sơ cá nhân</Link>
              </Button>
              <Button asChild>
                <Link to="/">Về trang chủ</Link>
              </Button>
            </>
          }
        />
      </div>
    );
  }

  return <>{children}</>;
}
