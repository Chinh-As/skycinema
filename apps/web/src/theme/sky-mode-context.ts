import { createContext, useContext } from 'react';

export const SKY_MODES = ['dawn', 'day', 'dusk'] as const;
export type SkyMode = (typeof SKY_MODES)[number];

export const SKY_MODE_LABELS: Record<SkyMode, string> = {
  dawn: 'Bình minh',
  day: 'Ban ngày',
  dusk: 'Hoàng hôn',
};

export const SKY_MODE_STORAGE_KEY = 'skycinema.sky-mode';

export type SkyModeOrigin = { x: number; y: number };

type SkyModeContextValue = {
  mode: SkyMode;
  setMode: (mode: SkyMode, origin?: SkyModeOrigin) => void;
};

export const SkyModeContext = createContext<SkyModeContextValue | null>(null);

export function isSkyMode(value: unknown): value is SkyMode {
  return (
    typeof value === 'string' &&
    (SKY_MODES as readonly string[]).includes(value)
  );
}

export function useSkyMode() {
  const value = useContext(SkyModeContext);
  if (!value) {
    throw new Error('useSkyMode phải được dùng bên trong SkyModeProvider');
  }
  return value;
}
