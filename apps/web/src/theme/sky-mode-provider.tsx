import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  SkyModeContext,
  SKY_MODE_STORAGE_KEY,
  isSkyMode,
  type SkyMode,
  type SkyModeOrigin,
} from './sky-mode-context';

const REVEAL_DURATION_MS = 1200;

function readInitialMode(): SkyMode {
  try {
    const saved = localStorage.getItem(SKY_MODE_STORAGE_KEY);
    if (isSkyMode(saved)) return saved;
  } catch {
    // Fall back to the server-rendered document attribute.
  }
  const current = document.documentElement.dataset.sky;
  return isSkyMode(current) ? current : 'day';
}

function persistMode(mode: SkyMode) {
  try {
    localStorage.setItem(SKY_MODE_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

export function SkyModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<SkyMode>(readInitialMode);

  const setMode = useCallback((next: SkyMode, origin?: SkyModeOrigin) => {
    const root = document.documentElement;
    if (root.dataset.sky === next) return;

    const apply = () => {
      root.dataset.sky = next;
      flushSync(() => setModeState(next));
      persistMode(next);
    };

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (
      prefersReducedMotion ||
      typeof document.startViewTransition !== 'function'
    ) {
      apply();
      return;
    }

    const x = origin?.x ?? window.innerWidth / 2;
    const y = origin?.y ?? 0;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = document.startViewTransition(apply);
    transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: REVEAL_DURATION_MS,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);

  return <SkyModeContext value={value}>{children}</SkyModeContext>;
}
