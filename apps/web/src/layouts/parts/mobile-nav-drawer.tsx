import { ChevronRight } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { usePreviewSession } from '../../app/preview-session-context';
import { getUserInitials, useAuth } from '../../features/auth/auth-context';
import { Button } from '../../components/ui/button';
import { Drawer } from '../../components/ui/drawer';
import { MotionToggle } from '../../components/sky/motion-toggle';
import { SkyModeOptions } from '../../components/sky/sky-mode-options';
import { cn } from '../../lib/utils';
import { AccountAvatar } from './account-menu';
import { ACCOUNT_LINKS, CUSTOMER_NAV } from './nav-items';

const DRAWER_NAV = [{ to: '/', label: 'Trang chủ' }, ...CUSTOMER_NAV];

const sectionTitle = 'mb-2 font-display text-2xl text-foreground';

export function MobileNavDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const auth = useAuth();
  const session = usePreviewSession();
  const signedIn = auth.isAuthenticated || session.signedIn;
  const displayName = auth.user?.fullName ?? session.displayName;
  const initials = auth.user
    ? getUserInitials(auth.user.fullName)
    : session.initials;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Menu"
      side="right"
      className="w-[min(88vw,22rem)]"
    >
      <nav aria-label="Điều hướng chính trên di động">
        <ul className="grid gap-1">
          {DRAWER_NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    'relative flex min-h-12 items-center rounded-control px-4 text-base transition-colors duration-150 hover:bg-accent',
                    isActive &&
                      'bg-accent font-semibold before:absolute before:top-2 before:bottom-2 before:-left-1 before:w-[3px] before:rounded-full before:bg-highlight',
                  )
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="my-5 border-t border-border" />
      <SkyModeOptions
        legend="Chế độ trời"
        legendHidden={false}
        legendClassName={sectionTitle}
      />
      <MotionToggle className="mt-1" />

      <div className="my-5 border-t border-border" />
      <section aria-labelledby="drawer-account">
        <h2 id="drawer-account" className={sectionTitle}>
          Tài khoản
        </h2>
        {signedIn ? (
          <div className="grid gap-1">
            <p className="mb-2 flex items-center gap-3 text-sm font-semibold">
              <AccountAvatar initials={initials} />
              {displayName}
            </p>
            {ACCOUNT_LINKS.slice(0, 2).map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={onClose}
                className="flex min-h-11 items-center rounded-control px-4 text-base transition-colors hover:bg-accent"
              >
                {item.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => {
                if (auth.isAuthenticated) {
                  auth.logout();
                } else {
                  session.signOut();
                }
                onClose();
              }}
              className="flex min-h-11 items-center rounded-control px-4 text-left text-base transition-colors hover:bg-accent"
            >
              Đăng xuất
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Button asChild variant="secondary" onClick={onClose}>
              <Link to="/login">Đăng nhập</Link>
            </Button>
            <Button asChild variant="outline" onClick={onClose}>
              <Link to="/register">Đăng ký</Link>
            </Button>
          </div>
        )}
      </section>

      <Link
        to="/admin"
        onClick={onClose}
        className="mt-5 flex min-h-12 items-center justify-between rounded-control px-4 text-base transition-colors hover:bg-accent"
      >
        Quản trị (xem trước)
        <ChevronRight
          aria-hidden="true"
          className="size-5 text-muted-foreground"
        />
      </Link>
    </Drawer>
  );
}
