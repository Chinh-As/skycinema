import type { SkyMode } from '../../theme/sky-mode-context';

export function heroWideSrcSet(mode: SkyMode) {
  return [1280, 1920, 2560]
    .map((width) => `/images/hero/hero-${mode}-desktop-${width}.webp ${width}w`)
    .join(', ');
}

export function heroNarrowSrcSet(mode: SkyMode) {
  return [720, 1086]
    .map((width) => `/images/hero/hero-${mode}-mobile-${width}.webp ${width}w`)
    .join(', ');
}
