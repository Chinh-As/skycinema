import {
  Outlet,
  ScrollRestoration,
  useLocation,
  useMatches,
} from 'react-router-dom';
import { getHandle } from '../app/route-handle';
import { SkyBackdrop } from '../components/sky/sky-backdrop';
import { useMediaQuery } from '../hooks/use-media-query';
import { AssistantLauncher } from '../features/assistant/assistant-launcher';
import { SiteFooter } from './parts/site-footer';
import { SiteHeader } from './parts/site-header';

const DESKTOP_QUERY = '(min-width: 1024px)';

export function CustomerLayout() {
  const location = useLocation();
  const matches = useMatches();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const overlayMode = matches
    .map((match) => getHandle(match)?.headerOverlay)
    .find((value) => value !== undefined);
  const overlay =
    overlayMode === true || (overlayMode === 'below-lg' && !desktop);

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip text-foreground">
      <SkyBackdrop />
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
