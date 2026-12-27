import { describe, expect, it } from 'vitest';
import {
  choosePerch,
  perchSlots,
  type Obstacle,
  type Perch,
} from '../../apps/web/src/features/assistant/balloon-perch';

const screen = {
  viewport: { width: 1280, height: 900 },
  size: { width: 84, height: 112 },
  rightGap: 24,
  lowGap: 24,
};
const [home = 0, middle = 0, low = 0] = perchSlots(screen);

const block = (top: number, bottom: number, isControl = false): Obstacle => ({
  left: 1100,
  right: 1250,
  top,
  bottom,
  isControl,
});
const perch = (obstacles: Obstacle[], current?: Perch) =>
  choosePerch({ ...screen, obstacles, current });

describe('where Mây parks', () => {
  it('prefers a third of the screen from the bottom', () => {
    expect(home + screen.size.height / 2).toBe(600);
    expect(perch([])).toEqual({ y: home, pose: 'free' });
  });

  it('moves to the next free place and comes back home', () => {
    const overHome = block(home, home + 20);
    expect(perch([overHome])).toEqual({ y: middle, pose: 'free' });
    expect(perch([overHome, block(middle, middle + 20)])).toEqual({
      y: low,
      pose: 'free',
    });
    expect(perch([], { y: low, pose: 'free' })).toEqual({
      y: home,
      pose: 'free',
    });
  });

  it('stays where it is while that place is still free', () => {
    const current: Perch = { y: low, pose: 'free' };
    expect(perch([block(home, home + 20)], current)).toEqual(current);
  });

  it('tucks into the edge when content fills the side', () => {
    expect(perch([block(0, 900)])).toEqual({ y: home, pose: 'tucked' });
  });

  it('tucks where it covers no control, or leaves when it cannot', () => {
    const poster = { ...block(0, 900), right: 1280 };
    const button = { ...block(home, home + 60, true), right: 1280 };
    expect(perch([poster, button])).toEqual({ y: middle, pose: 'tucked' });
    expect(perch([{ ...poster, isControl: true }]).pose).toBe('hidden');
  });

  it('stays below the header and above the bottom bar on short screens', () => {
    const slots = perchSlots({
      viewport: { width: 640, height: 320 },
      size: screen.size,
      lowGap: 24,
    });
    expect(Math.min(...slots)).toBeGreaterThanOrEqual(80);
    expect(Math.max(...slots) + screen.size.height).toBeLessThanOrEqual(296);
  });
});
