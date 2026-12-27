import {
  Outlet,
  ScrollRestoration,
  useLocation,
  useMatches,
} from 'react-router';
import { getHandle } from '../app/route-handle';
import { SkyBackdrop } from '../components/sky/sky-backdrop';
import { AssistantLauncher } from '../features/assistant/assistant-launcher';
import { NavigationProgress } from './parts/navigation-progress';
import { SiteFooter } from './parts/site-footer';
import { SiteHeader } from './parts/site-header';

export function CustomerLayout() {
  const location = useLocation();
  const matches = useMatches();
  const overlay = matches.some((match) => getHandle(match)?.headerOverlay);

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip text-foreground">
      <SkyBackdrop />
      <NavigationProgress />
      <a
        href="#content"
        className="sr-only rounded-control bg-card px-4 py-3 font-semibold text-foreground shadow-float focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Đến nội dung chính
      </a>
      <SiteHeader overlay={overlay} />
      <main id="content" tabIndex={-1} className="flex-1 focus:outline-none">
        <div
          key={location.pathname}
          className="motion-safe:animate-[page-in_200ms_ease-out]"
        >
          <Outlet />
        </div>
      </main>
      <SiteFooter />
      <AssistantLauncher />
      <ScrollRestoration getKey={(entry) => entry.pathname} />
    </div>
  );
}
