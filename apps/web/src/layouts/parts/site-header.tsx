import { Menu } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { usePreviewSession } from '../../app/preview-session-context';
import { useAuth } from '../../features/auth/auth-context';
import { Logo } from '../../components/brand/logo';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { AccountMenu } from './account-menu';
import { MobileNavDrawer } from './mobile-nav-drawer';
import { CUSTOMER_NAV } from './nav-items';
import { SkyModeMenu } from './sky-mode-menu';

const SOLID_AFTER_PX = 48;

export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  const auth = useAuth();
  const session = usePreviewSession();
  const signedIn = auth.isAuthenticated || session.signedIn;
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!overlay) return;
    const update = () => setScrolled(window.scrollY > SOLID_AFTER_PX);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [overlay]);

  const transparent = overlay && !scrolled;

  return (
    <header
      className={cn(
        'top-0 z-40 w-full transition-[background-color,border-color,box-shadow] duration-200',
        overlay ? 'fixed inset-x-0' : 'sticky',
        transparent
          ? 'surface-dark border-b border-transparent bg-linear-to-b from-navy/55 to-transparent text-white'
          : 'border-b border-white/60 bg-card/80 text-foreground shadow-[0_1px_0_rgb(16_47_80/0.04)] backdrop-blur-md',
      )}
    >
      <div className="page-container flex h-[72px] items-center gap-8">
        <Link
          to="/"
          aria-label="SkyCinema, về trang chủ"
          className="rounded-control"
        >
          <Logo />
        </Link>

        <nav aria-label="Điều hướng chính" className="hidden lg:block">
          <ul className="flex items-center gap-8">
            {CUSTOMER_NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'relative inline-flex min-h-11 items-center text-[15px] font-semibold transition-opacity duration-150 hover:opacity-80',
                      isActive &&
                        'after:absolute after:inset-x-0 after:bottom-1 after:h-0.5 after:rounded-full after:bg-current',
                      isActive && !transparent && 'after:bg-highlight',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto hidden items-center gap-3 lg:flex">
          <SkyModeMenu />
          {signedIn ? (
            <AccountMenu />
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center rounded-control px-3 text-[15px] font-semibold transition-opacity hover:opacity-80"
              >
                Đăng nhập
              </Link>
              <Button
                asChild
                variant={transparent ? 'light' : 'secondary'}
                className={cn(
                  transparent && 'bg-white/15 text-white hover:bg-white/25',
                )}
              >
                <Link to="/register">Đăng ký</Link>
              </Button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Mở menu"
          aria-expanded={drawerOpen}
          className="-mr-2 ml-auto inline-flex size-11 items-center justify-center rounded-control transition-colors hover:bg-current/10 lg:hidden"
        >
          <Menu aria-hidden="true" className="size-6" />
        </button>
      </div>

      <MobileNavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </header>
  );
}
