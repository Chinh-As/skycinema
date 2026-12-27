export const THEME_SWITCH_STYLES = `
@property --switch-t {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}

@keyframes switch-sun {
  to {
    rotate: 360deg;
  }
}

.theme-switch {
  --switch-height: 34px;
  --switch-width: 88px;
  --switch-gap: 2px;
  display: inline-flex;
  flex: none;
  align-items: center;
  min-height: 44px;
  border-radius: 999px;
  cursor: pointer;
}

.theme-switch-track {
  position: relative;
  isolation: isolate;
  display: block;
  width: var(--switch-width);
  height: var(--switch-height);
  overflow: hidden;
  border-radius: inherit;
  background: linear-gradient(#1f6a94, #6db4c9);
  box-shadow:
    0 0 0 1.5px rgb(255 255 255 / 0.55),
    0 2px 8px -3px rgb(16 47 80 / 0.35);

  &::before,
  &::after,
  .theme-switch-thumb::before,
  .theme-switch-thumb::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }

  &::before {
    background: linear-gradient(#27567f 10%, #b57c86 65%, #e08a6a);
  }

  &::after {
    background: linear-gradient(#0a1a33, #2b679f);
  }

  &::before,
  .theme-switch-thumb::before {
    opacity: clamp(0, min(var(--switch-t), 1 - var(--switch-t)) * 2.8, 1);
  }

  &::after,
  .theme-switch-thumb::after {
    opacity: clamp(0, (var(--switch-t) - 0.5) / 0.4, 1);
  }

  svg {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  .theme-switch-plane {
    inset: 5px auto auto 0;
    width: 18px;
    height: 12px;
    filter: drop-shadow(0 1px 1px rgb(16 47 80 / 0.35));
    transform: translateX(
      calc(59px - 34px * clamp(0, (var(--switch-t) - 0.25) / 0.5, 1))
    );
  }
}

.theme-switch-thumb {
  position: absolute;
  top: var(--switch-gap);
  left: var(--switch-gap);
  z-index: 2;
  width: calc(var(--switch-height) - 2 * var(--switch-gap));
  aspect-ratio: 1;
  border-radius: 50%;
  background: linear-gradient(145deg, #f2cd84, #dc9d45);
  box-shadow:
    inset 0 0 0 1.5px #fbeed2,
    0 2px 5px rgb(16 47 80 / 0.35);
  transform: translateX(
    calc((var(--switch-width) - var(--switch-height)) * var(--switch-t))
  );

  &::before {
    background: linear-gradient(145deg, #ef8658, #d4735f);
    box-shadow: inset 0 0 0 1.5px #ffd9c2;
  }

  &::after {
    background: linear-gradient(145deg, #2c4a7c, #13254a);
    box-shadow: inset 0 0 0 2px #b9c9e6;
  }
}

.theme-switch-day-trail {
  opacity: clamp(0, 1 - var(--switch-t) / 0.25, 1);
}

.theme-switch-day-clouds {
  opacity: clamp(0, 1 - (var(--switch-t) - 0.35) / 0.35, 1);
  transform: translateX(calc(-30px * var(--switch-t)));
}

.theme-switch-night-clouds {
  opacity: clamp(0, (var(--switch-t) - 0.4) / 0.35, 1);
  transform: translateX(calc(36px * (1 - var(--switch-t))));
}

.theme-switch-night-trail,
.theme-switch-stars {
  opacity: clamp(0, (var(--switch-t) - 0.72) / 0.26, 1);
}

.theme-switch-sun {
  opacity: clamp(0, 1 - (var(--switch-t) - 0.25) / 0.25, 1);
}

.theme-switch-rays {
  transform: scale(calc(1 - 0.55 * clamp(0, var(--switch-t) / 0.4, 1)));
}

.theme-switch-crescent {
  opacity: clamp(0, (var(--switch-t) - 0.38) / 0.14, 1);
  transform: rotate(calc(-50deg * (1 - var(--switch-t))))
    scale(calc(0.35 + 0.65 * clamp(0, (var(--switch-t) - 0.38) / 0.5, 1)));
}

[data-sky='night'] .theme-switch-track {
  --switch-t: 1;

  box-shadow:
    0 0 0 2px #8ea9ca,
    0 5px 14px -3px rgb(0 0 0 / 0.7);
}

@media (prefers-reduced-motion: no-preference) {
  .theme-switch-track {
    transition:
      --switch-t 700ms cubic-bezier(0.45, 0.1, 0.45, 0.95),
      box-shadow 700ms ease;
  }

  .theme-switch-sun {
    animation: switch-sun 48s linear infinite;
  }

  [data-sky='night'] .theme-switch-sun {
    animation-play-state: paused;
  }
}
`;
