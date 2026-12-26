import { createContext, useContext } from 'react';

export const SKY_MODES = ['day', 'night'] as const;
export type SkyMode = (typeof SKY_MODES)[number];

export const SKY_MODE_LABELS: Record<SkyMode, string> = {
  day: 'Ban ngày',
  night: 'Ban đêm',
};

export const SKY_MODE_STORAGE_KEY = 'skycinema.sky-mode';

type SkyModeContextValue = {
  mode: SkyMode;
  setMode: (mode: SkyMode) => void;
};

export const SkyModeContext = createContext<SkyModeContextValue | null>(null);

export function toSkyMode(value: string | null | undefined): SkyMode {
  return value === 'night' || value === 'dusk' ? 'night' : 'day';
}

export function useSkyMode() {
  const value = useContext(SkyModeContext);
  if (!value) {
    throw new Error('useSkyMode phải được dùng bên trong SkyModeProvider');
  }
  return value;
}
