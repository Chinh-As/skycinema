import { SkyBackdrop } from '../components/sky/sky-backdrop';
import { Menu } from 'lucide-react';
import { useState } from 'react';
import {
  Link,
  Outlet,
  ScrollRestoration,
  useLocation,
  useMatches,
} from 'react-router-dom';
import { getHandle } from '../app/route-handle';
import { Button } from '../components/ui/button';
import { Drawer } from '../components/ui/drawer';
import { getUserInitials, useAuth } from '../features/auth/auth-context';
import { ROLE_LABELS } from '../features/auth/labels';
import { AccountAvatar } from './parts/account-menu';
import { AdminNav, findAdminNav } from './parts/admin-nav';
import { SkyModeMenu } from './parts/sky-mode-menu';

function AdminBreadcrumb() {
  const location = useLocation();
  const matches = useMatches();
  const nav = findAdminNav(location.pathname);
  const title = getHandle(matches.at(-1))?.title;
  const trail = [nav?.group.label, nav?.item.label];
  if (title && !trail.includes(title)) trail.push(title);
  const labels = trail.filter((value): value is string => Boolean(value));

  return (
    <nav aria-label="Vị trí trang" className="hidden lg:block">
      <ol className="flex items-center gap-3 text-sm text-foreground">
        <li>
          <Link
            to="/admin"
            className="rounded-sm underline-offset-4 hover:underline"
          >
            Quản trị
          </Link>
        </li>
        {labels.map((label, index) => (
          <li key={index} className="flex items-center gap-3">
            <span aria-hidden="true" className="text-muted-foreground">
              /
            </span>
            <span
              aria-current={index === labels.length - 1 ? 'page' : undefined}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function AdminLayout() {
  const location = useLocation();
  const matches = useMatches();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, isAuthenticated, logout } = useAuth();
  const nav = findAdminNav(location.pathname);
  const shortTitle =
    nav?.item.label ?? getHandle(matches.at(-1))?.title ?? 'Quản trị';
  const displayName = user ? user.fullName : 'Quản trị viên';
  const displayRole = user ? ROLE_LABELS[user.role] : 'Tài khoản mẫu';
  const avatarInitials = user ? getUserInitials(user.fullName) : 'QT';

  return (
    <div className="relative isolate min-h-dvh text-foreground lg:grid lg:grid-cols-[212px_minmax(0,1fr)]">
      <a
        href="#content"
        className="sr-only rounded-control bg-card px-4 py-3 font-semibold text-foreground shadow-float focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Đến nội dung chính
      </a>
      <SkyBackdrop quiet />
      <aside className="surface-dark hidden bg-navy text-white lg:block">
        <div className="sticky top-0 h-dvh overflow-y-auto px-4 py-6">
          <AdminNav tone="dark" />
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
          <div className="flex h-[72px] items-center gap-3 px-4 md:px-8">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Mở menu quản trị"
              aria-expanded={menuOpen}
              className="-ml-2 inline-flex size-11 items-center justify-center rounded-control transition-colors hover:bg-accent lg:hidden"
            >
              <Menu aria-hidden="true" className="size-6" />
            </button>
            <p className="text-lg font-semibold lg:hidden">{shortTitle}</p>
            <AdminBreadcrumb />
            <div className="ml-auto flex items-center gap-2">
              <SkyModeMenu />
              <div className="flex items-center gap-3">
                <AccountAvatar initials={avatarInitials} />
                <span className="grid leading-tight">
                  <span className="text-sm font-semibold">
                    {user ? (
                      <span className="max-w-[140px] truncate">
                        {displayName}
                      </span>
                    ) : (
                      <>
                        <span className="sm:hidden">Quản trị</span>
                        <span className="hidden sm:inline">{displayName}</span>
                      </>
                    )}
                  </span>
                  <span className="hidden text-xs text-muted-foreground sm:block">
                    {displayRole}
                  </span>
                </span>
                {isAuthenticated ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void logout()}
                  >
                    Đăng xuất
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main
          id="content"
          tabIndex={-1}
          className="flex-1 px-4 py-6 focus:outline-none md:px-8 md:py-8"
        >
          <div
            key={location.pathname}
            className="motion-safe:animate-[page-in_200ms_ease-out]"
          >
            <Outlet />
          </div>
        </main>
        <footer className="mx-4 border-t border-border py-3 text-sm text-muted-foreground md:mx-8">
          SkyCinema · Quản trị nội dung
        </footer>
      </div>

      <Drawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Menu quản trị"
        side="left"
      >
        <AdminNav tone="light" onNavigate={() => setMenuOpen(false)} />
      </Drawer>
      <ScrollRestoration getKey={(entry) => entry.pathname} />
    </div>
  );
}
