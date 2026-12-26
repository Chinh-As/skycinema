import { describe, expect, it } from 'vitest';
import {
  cardPose,
  easeOutCubic,
  introProgress,
  signedOffset,
  targetFor,
  wrapIndex,
} from '../../apps/web/src/features/movies/components/orbit-math';

describe('orbit-math', () => {
  it('wraps indices in both directions', () => {
    expect(wrapIndex(9, 9)).toBe(0);
    expect(wrapIndex(-1, 9)).toBe(8);
    expect(wrapIndex(-10, 9)).toBe(8);
    expect(wrapIndex(3, 0)).toBe(0);
  });

  it('gives the shortest signed distance around the ring', () => {
    expect(signedOffset(1, 0, 9)).toBe(1);
    expect(signedOffset(8, 0, 9)).toBe(-1);
    expect(signedOffset(0, 8, 9)).toBe(1);
    expect(signedOffset(2, 0.5, 9)).toBeCloseTo(1.5);
    expect(signedOffset(0, 12, 9)).toBe(-3);
  });

  it('rotates to a card by the shortest path from any position', () => {
    expect(targetFor(8, 0, 9)).toBe(-1);
    expect(targetFor(1, 17, 9)).toBe(19);
    expect(wrapIndex(targetFor(4, -20, 9), 9)).toBe(4);
  });

  it('keeps the front card centred, flat and largest', () => {
    expect(cardPose(0, 9)).toEqual({ x: 0, scale: 1, tilt: -0, opacity: 1 });
    for (const offset of [1, 2, 3]) {
      expect(cardPose(offset, 9).scale).toBeLessThan(1);
    }
  });

  it('mirrors both sides and tilts them towards the centre', () => {
    for (const offset of [0.5, 1, 2.25, 3]) {
      const right = cardPose(offset, 9);
      const left = cardPose(-offset, 9);
      expect(left.x).toBeCloseTo(-right.x);
      expect(left.tilt).toBeCloseTo(-right.tilt);
      expect(right.x).toBeGreaterThan(0);
      expect(right.tilt).toBeLessThan(0);
    }
  });

  it('never lets neighbouring cards overlap, even while turning', () => {
    const halfWidth = (offset: number) => {
      const { scale, tilt } = cardPose(offset, 9);
      return (scale * Math.cos((tilt * Math.PI) / 180)) / 2;
    };
    for (let offset = -3; offset <= 2; offset += 0.1) {
      const gap =
        cardPose(offset + 1, 9).x -
        cardPose(offset, 9).x -
        halfWidth(offset) -
        halfWidth(offset + 1);
      expect(gap).toBeGreaterThan(0);
    }
  });

  it('shows three cards per side and fades the rest', () => {
    expect(cardPose(3, 9).opacity).toBe(1);
    expect(cardPose(3.6, 9).opacity).toBeCloseTo(0);
    expect(cardPose(4, 9).opacity).toBe(0);
    expect(cardPose(2, 4).opacity).toBe(0);
    expect(cardPose(1.5, 4).opacity).toBe(1);
    expect(cardPose(0, 1).opacity).toBe(1);
  });

  it('eases and staggers the intro from the centre outwards', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(2)).toBe(1);
    expect(introProgress(0, 0, 700)).toBe(0);
    expect(introProgress(700, 4, 700)).toBe(1);
    expect(introProgress(200, 0, 700)).toBeGreaterThan(
      introProgress(200, 3, 700),
    );
  });
});
