import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Building2,
  Film,
  LayoutDashboard,
  Menu,
  QrCode,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

const ADMIN_GROUPS = [
  {
    label: 'Vận hành',
    items: [
      {
        to: '/admin/bookings',
        label: 'Đặt chỗ & vé',
        icon: Ticket,
        end: false,
      },
      {
        to: '/admin/check-in',
        label: 'Soát vé check-in',
        icon: QrCode,
        end: false,
      },
    ],
  },
  {
    label: 'Quản trị',
    items: [
      { to: '/admin', label: 'Tổng quan', icon: LayoutDashboard, end: true },
      { to: '/admin/users', label: 'Người dùng', icon: Users, end: false },
      { to: '/admin/movies', label: 'Phim', icon: Film, end: false },
      {
        to: '/admin/cinemas',
        label: 'Rạp & suất chiếu',
        icon: Building2,
        end: false,
      },
      { to: '/admin/reports', label: 'Báo cáo', icon: BarChart3, end: false },
    ],
  },
] as const;

export function AdminLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const navContent = (
    <div className="flex flex-1 flex-col justify-between gap-6">
      <nav aria-label="Quản trị" className="space-y-6">
        {ADMIN_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1.5">
            <p className="px-3 text-sm font-semibold text-muted-foreground">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition-[background-color,color] duration-150 ${
                        isActive
                          ? 'bg-accent/70 text-sky-950'
                          : 'text-muted-foreground hover:bg-sky-50 hover:text-foreground'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-3 border-t border-border pt-4 text-sm">
        <Link
          to="/"
          className="inline-flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-primary transition-[background-color] duration-150 hover:bg-sky-50"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Về trang khách hàng</span>
        </Link>
        <p className="px-3 text-sm text-muted-foreground">
          Chế độ giao diện mẫu
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[250px_minmax(0,1fr)]">
      {/* Mobile compact top bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-white md:hidden">
        <div className="flex h-16 items-center justify-between gap-3 px-4">
          <Link
            to="/admin"
            className="text-lg font-extrabold tracking-tight text-sky-900"
          >
            SkyCinema Vận hành
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="admin-mobile-nav"
            aria-label={
              mobileMenuOpen ? 'Đóng menu quản trị' : 'Mở menu quản trị'
            }
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-[background-color] duration-150 hover:bg-sky-50"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {mobileMenuOpen && (
          <div
            id="admin-mobile-nav"
            className="border-t border-border bg-white px-4 py-4"
          >
            {navContent}
          </div>
        )}
      </header>

      {/* Desktop fixed 250px sidebar */}
      <aside className="hidden flex-col border-r border-border bg-white p-5 md:flex">
        <div className="mb-6 border-b border-border pb-4">
          <Link
            to="/"
            className="block text-xl font-extrabold tracking-tight text-sky-900"
          >
            SkyCinema
          </Link>
          <p className="mt-1 text-sm text-muted-foreground">
            Quản trị &amp; vận hành rạp
          </p>
        </div>
        {navContent}
      </aside>

      <main id="content" className="min-w-0 p-5 sm:p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}
