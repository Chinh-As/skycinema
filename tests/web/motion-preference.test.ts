// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  MOTION_STORAGE_KEY,
  setMotionPaused,
} from '../../apps/web/src/theme/motion-preference';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.motion;
});

describe('motion preference', () => {
  it('pauses motion on <html> and remembers the choice', () => {
    setMotionPaused(true);
    expect(document.documentElement.dataset.motion).toBe('paused');
    expect(localStorage.getItem(MOTION_STORAGE_KEY)).toBe('paused');
  });

  it('removes the attribute when motion is turned back on', () => {
    setMotionPaused(true);
    setMotionPaused(false);
    expect(document.documentElement.hasAttribute('data-motion')).toBe(false);
    expect(localStorage.getItem(MOTION_STORAGE_KEY)).toBe('on');
  });

  it('notifies subscribers in the same tab', () => {
    let calls = 0;
    const listener = () => {
      calls += 1;
    };
    window.addEventListener('skycinema:motion', listener);
    setMotionPaused(true);
    window.removeEventListener('skycinema:motion', listener);
    expect(calls).toBe(1);
  });
});
