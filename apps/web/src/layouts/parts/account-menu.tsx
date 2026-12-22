import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePreviewSession } from '../../app/preview-session-context';
import { getUserInitials, useAuth } from '../../features/auth/auth-context';
import { Popover } from '../../components/ui/popover';
import { useToast } from '../../components/ui/toast-context';
import { ACCOUNT_LINKS } from './nav-items';

export function AccountAvatar({ initials }: { initials: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-10 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground ring-2 ring-white/70"
    >
      {initials}
    </span>
  );
}

export function AccountMenu() {
  const auth = useAuth();
  const session = usePreviewSession();
  const { toast } = useToast();
  const displayName = auth.user?.fullName ?? session.displayName;
  const initials = auth.user
    ? getUserInitials(auth.user.fullName)
    : session.initials;

  return (
    <Popover
      panelClassName="w-64"
      renderTrigger={(trigger) => (
        <button
          {...trigger}
          type="button"
          className="inline-flex min-h-11 items-center gap-3 rounded-control pr-2 pl-1 text-sm font-semibold transition-colors duration-150 hover:bg-current/10"
        >
          <span aria-hidden="true">
            <AccountAvatar initials={initials} />
          </span>
          <span>
            <span className="sr-only">Tài khoản: </span>
            {displayName}
          </span>
          <ChevronDown aria-hidden="true" className="size-4" />
        </button>
      )}
    >
      {(close) => (
        <ul className="grid">
          {ACCOUNT_LINKS.map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                onClick={() => close({ returnFocus: false })}
                className="flex min-h-11 items-center justify-between gap-3 rounded-control px-3 text-sm transition-colors duration-150 hover:bg-accent"
              >
                {item.label}
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
          <li className="mt-1 border-t border-border pt-1">
            <button
              type="button"
              onClick={() => {
                if (auth.isAuthenticated) {
                  auth.logout();
                  close({ returnFocus: false });
                  toast({ title: 'Đã đăng xuất khỏi tài khoản' });
                } else {
                  session.signOut();
                  close({ returnFocus: false });
                  toast({ title: 'Đã thoát chế độ xem trước đăng nhập' });
                }
              }}
              className="flex min-h-11 w-full items-center rounded-control px-3 text-left text-sm transition-colors duration-150 hover:bg-accent"
            >
              Đăng xuất
            </button>
          </li>
        </ul>
      )}
    </Popover>
  );
}
