import {
  ArrowLeft,
  BadgeDollarSign,
  Building2,
  CalendarClock,
  ChartColumn,
  Film,
  Popcorn,
  ScanLine,
  Tags,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Logo } from '../../components/brand/logo';
import { useAuth } from '../../features/auth/auth-context';
import { cn } from '../../lib/utils';

type AdminNavItem = { to: string; label: string; icon: LucideIcon };
type AdminNavGroup = { label: string; items: AdminNavItem[] };

export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: 'Nội dung',
    items: [
      { to: '/admin/movies', label: 'Phim', icon: Film },
      { to: '/admin/genres', label: 'Thể loại', icon: Tags },
    ],
  },
  {
    label: 'Rạp & suất',
    items: [
      { to: '/admin/cinemas', label: 'Rạp', icon: Building2 },
      { to: '/admin/showtimes', label: 'Suất chiếu', icon: CalendarClock },
      { to: '/admin/pricing', label: 'Giá vé', icon: BadgeDollarSign },
      { to: '/admin/combos', label: 'Combo', icon: Popcorn },
    ],
  },
  {
    label: 'Vận hành',
    items: [
      { to: '/admin/bookings', label: 'Đặt chỗ', icon: Ticket },
      { to: '/admin/check-in', label: 'Soát vé', icon: ScanLine },
    ],
  },
  {
    label: 'Báo cáo',
    items: [{ to: '/admin/reports', label: 'Tổng quan', icon: ChartColumn }],
  },
  {
    label: 'Người dùng',
    items: [{ to: '/admin/users', label: 'Tài khoản', icon: Users }],
  },
];

export function findAdminNav(pathname: string) {
  let found: { group: AdminNavGroup; item: AdminNavItem } | null = null;
  for (const group of ADMIN_NAV) {
    for (const item of group.items) {
      const matches =
        pathname === item.to || pathname.startsWith(`${item.to}/`);
      if (matches && (!found || item.to.length > found.item.to.length)) {
        found = { group, item };
      }
    }
  }
  return found;
}

type AdminNavProps = {
  tone: 'dark' | 'light';
  onNavigate?: () => void;
};

const schedulingPaths = ['/admin/showtimes', '/admin/pricing', '/admin/combos'];

export function AdminNav({ tone, onNavigate }: AdminNavProps) {
  const { pathname, search } = useLocation();
  const filters = new URLSearchParams();
  if (schedulingPaths.includes(pathname.toLowerCase().replace(/\/+$/, ''))) {
    const current = new URLSearchParams(search);
    for (const key of ['cinemaId', 'date', 'status']) {
      const value = current.get(key);
      if (value) filters.set(key, value);
    }
  }
  const dark = tone === 'dark';
  const { user } = useAuth();

  return (
    <div className="flex h-full flex-col gap-6">
      {dark && (
        <Link
          to="/"
          onClick={onNavigate}
          aria-label="SkyCinema, về trang khách"
          className="self-start rounded-control px-1"
        >
          <Logo />
        </Link>
      )}
      <nav aria-label="Quản trị" className="grid gap-5">
        {ADMIN_NAV.map((group) => (
          <div key={group.label} className="grid gap-1">
            <p
              className={cn(
                'px-3 text-[13px] font-semibold',
                dark ? 'text-white/65' : 'text-muted-foreground',
              )}
            >
              {group.label}
            </p>
            <ul className="grid gap-0.5">
              {group.items
                .filter(
                  (item) =>
                    item.to !== '/admin/combos' || user?.role === 'admin',
                )
                .map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={
                        schedulingPaths.includes(item.to) && filters.size
                          ? item.to + '?' + filters
                          : item.to
                      }
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          'relative flex min-h-10 items-center gap-3 rounded-control px-3 text-[15px] transition-colors duration-150',
                          dark
                            ? 'text-white hover:bg-white/10'
                            : 'text-foreground hover:bg-accent',
                          isActive &&
                            'font-semibold before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[3px] before:rounded-full',
                          isActive &&
                            (dark
                              ? 'bg-white/14 before:bg-[#9cc9dc] dawn:before:bg-[#f0a98a] dusk:before:bg-[#f0a98a]'
                              : 'bg-accent before:bg-highlight'),
                        )
                      }
                    >
                      <item.icon
                        aria-hidden="true"
                        className="size-4 shrink-0"
                      />
                      {item.label}
                    </NavLink>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </nav>
      <div
        className={cn(
          'mt-auto border-t pt-4',
          dark ? 'border-white/20' : 'border-border',
        )}
      >
        <Link
          to="/"
          onClick={onNavigate}
          className={cn(
            'flex min-h-11 items-center gap-2 rounded-control px-3 text-[15px] font-semibold transition-colors duration-150',
            dark ? 'text-white hover:bg-white/10' : 'hover:bg-accent',
          )}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Về trang khách
        </Link>
      </div>
    </div>
  );
}
