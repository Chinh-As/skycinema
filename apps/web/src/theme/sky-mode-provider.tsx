import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  SkyModeContext,
  SKY_MODE_STORAGE_KEY,
  toSkyMode,
  type SkyMode,
} from './sky-mode-context';

function readInitialMode(): SkyMode {
  try {
    const saved = localStorage.getItem(SKY_MODE_STORAGE_KEY);
    if (saved) return toSkyMode(saved);
  } catch {
    // Fall back to the attribute set by theme-init.js.
  }
  return toSkyMode(document.documentElement.dataset.sky);
}

function persistMode(mode: SkyMode) {
  try {
    localStorage.setItem(SKY_MODE_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

function prefersStill() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function SkyModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<SkyMode>(readInitialMode);

  const setMode = useCallback((next: SkyMode) => {
    const root = document.documentElement;
    if (root.dataset.sky === next) return;

    const apply = () => {
      root.dataset.sky = next;
      flushSync(() => setModeState(next));
      persistMode(next);
    };

    if (prefersStill() || typeof document.startViewTransition !== 'function') {
      apply();
      return;
    }
    document.startViewTransition(apply).ready.catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);

  return <SkyModeContext value={value}>{children}</SkyModeContext>;
}
