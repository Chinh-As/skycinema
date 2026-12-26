// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeSwitch } from '../../apps/web/src/components/sky/theme-switch';
import {
  SKY_MODE_STORAGE_KEY,
  toSkyMode,
} from '../../apps/web/src/theme/sky-mode-context';
import { SkyModeProvider } from '../../apps/web/src/theme/sky-mode-provider';

const themeInit = readFileSync('apps/web/public/theme-init.js', 'utf8');
const root = document.documentElement;

function renderSwitch() {
  return render(
    <SkyModeProvider>
      <ThemeSwitch />
    </SkyModeProvider>,
  );
}

function themeSwitch() {
  return screen.getByRole('switch', { name: 'Ban đêm' });
}

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false })),
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete root.dataset.sky;
  vi.unstubAllGlobals();
});

describe('sky mode', () => {
  it.each([
    [null, 'day'],
    ['day', 'day'],
    ['dawn', 'day'],
    ['dusk', 'night'],
    ['night', 'night'],
    ['unknown', 'day'],
  ])(
    'maps saved value %s to %s before and after React loads',
    (saved, mode) => {
      if (saved) localStorage.setItem(SKY_MODE_STORAGE_KEY, saved);
      new Function(themeInit)();
      expect(root.dataset.sky).toBe(mode);
      expect(toSkyMode(saved)).toBe(mode);
      renderSwitch();
      expect(themeSwitch()).toHaveAttribute(
        'aria-checked',
        String(mode === 'night'),
      );
    },
  );

  it('switches with one press and remembers the choice', () => {
    root.dataset.sky = 'day';
    renderSwitch();
    fireEvent.click(themeSwitch());
    expect(root.dataset.sky).toBe('night');
    expect(localStorage.getItem(SKY_MODE_STORAGE_KEY)).toBe('night');
    expect(themeSwitch()).toBeChecked();
    fireEvent.click(themeSwitch());
    expect(root.dataset.sky).toBe('day');
    expect(themeSwitch()).not.toBeChecked();
  });

  it('still switches when the browser blocks storage', () => {
    root.dataset.sky = 'day';
    renderSwitch();
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('blocked');
      });
    fireEvent.click(themeSwitch());
    setItem.mockRestore();
    expect(root.dataset.sky).toBe('night');
  });
});
