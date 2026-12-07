import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

const PRIMARY_NAV_ITEMS = [
  { to: '/movies', label: 'Phim' },
  { to: '/showtimes/demo-showtime-01/seats', label: 'Chọn ghế' },
  { to: '/lookup', label: 'Tra cứu vé' },
  { to: '/bookings', label: 'Vé của tôi' },
  { to: '/login', label: 'Tài khoản' },
] as const;

export function CustomerLayout() {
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

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-semibold transition-[background-color,color] duration-150 ${
      isActive
        ? 'bg-accent/70 text-sky-950'
        : 'text-muted-foreground hover:bg-sky-50 hover:text-foreground'
    }`;

  return (
    <div className="flex min-h-screen flex-col">
      <a className="skip" href="#content">
        Đến nội dung
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-white/95 backdrop-blur-sm">
        <div className="shell flex h-16 items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-2.5 text-xl font-extrabold tracking-tight text-sky-900"
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="28" height="28" rx="8" fill="#0369A1" />
              <path
                d="M7 10.5C7 9.67 7.67 9 8.5 9H19.5C20.33 9 21 9.67 21 10.5V12.2C20.17 12.42 19.55 13.17 19.55 14C19.55 14.83 20.17 15.58 21 15.8V17.5C21 18.33 20.33 19 19.5 19H8.5C7.67 19 7 18.33 7 17.5V15.8C7.83 15.58 8.45 14.83 8.45 14C8.45 13.17 7.83 12.42 7 12.2V10.5Z"
                fill="#7DD3FC"
              />
              <path
                d="M12.5 11.5V16.5"
                stroke="#0369A1"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeDasharray="1.5 2"
              />
            </svg>
            <span>SkyCinema</span>
          </Link>

          <nav
            aria-label="Điều hướng chính"
            className="hidden items-center gap-1 md:flex"
          >
            {PRIMARY_NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
            <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `inline-flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-semibold transition-[background-color,color] duration-150 ${
                  isActive
                    ? 'bg-accent/70 text-sky-950'
                    : 'text-primary hover:bg-sky-50'
                }`
              }
            >
              Quản trị
            </NavLink>
          </nav>

          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="customer-mobile-nav"
            aria-label={
              mobileMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'
            }
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-[background-color] duration-150 hover:bg-sky-50 md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {mobileMenuOpen && (
          <nav
            id="customer-mobile-nav"
            aria-label="Điều hướng di động"
            className="border-t border-border bg-card md:hidden"
          >
            <div className="shell flex flex-col gap-1 py-3">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <NavLink key={item.to} to={item.to} className={navLinkClass}>
                  {item.label}
                </NavLink>
              ))}
              <div className="my-1 border-t border-border" />
              <NavLink
                to="/admin"
                className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-sky-50"
              >
                Quản trị
              </NavLink>
            </div>
          </nav>
        )}
      </header>

      <main id="content" className="shell w-full flex-1">
        <Outlet />
      </main>

      <footer className="mt-12 border-t border-border bg-white/70">
        <div className="shell flex flex-col justify-between gap-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center">
          <div className="font-semibold text-foreground">
            SkyCinema
            <span className="ml-2 font-normal text-muted-foreground">
              Hệ thống đặt vé và vận hành rạp chiếu phim
            </span>
          </div>
          <nav
            aria-label="Liên kết chân trang"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium"
          >
            <Link to="/movies" className="hover:text-primary">
              Phim
            </Link>
            <Link
              to="/showtimes/demo-showtime-01/seats"
              className="hover:text-primary"
            >
              Chọn ghế
            </Link>
            <Link to="/lookup" className="hover:text-primary">
              Tra cứu vé
            </Link>
            <Link to="/bookings" className="hover:text-primary">
              Vé của tôi
            </Link>
            <Link to="/admin" className="hover:text-primary">
              Quản trị
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
