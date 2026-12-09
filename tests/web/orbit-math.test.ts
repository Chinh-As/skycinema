import { describe, expect, it } from 'vitest';
import {
  ORBIT_LAYOUTS,
  cardPose,
  easeOutCubic,
  introProgress,
  orbitDepth,
  orbitRadius,
  projectCard,
  signedOffset,
  stepDegrees,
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

  it('keeps the step angle small for long lists and capped for short ones', () => {
    expect(stepDegrees(9)).toBeCloseTo(18.667, 2);
    expect(stepDegrees(3)).toBe(24);
    expect(stepDegrees(0)).toBe(24);
  });

  it('places neighbouring cards about one card width apart on the arc', () => {
    const layout = ORBIT_LAYOUTS.wide;
    const step = stepDegrees(9);
    const radius = orbitRadius(layout, step);
    const arc = radius * ((step * Math.PI) / 180);
    expect(arc).toBeCloseTo(layout.cardWidth * layout.gap, 5);
  });

  it('shows the front card at the configured scale', () => {
    for (const layout of Object.values(ORBIT_LAYOUTS)) {
      const radius = orbitRadius(layout, stepDegrees(9));
      const depth = orbitDepth(layout, radius);
      const frontZ = depth - radius;
      const scale = layout.perspective / (layout.perspective - frontZ);
      expect(scale).toBeCloseTo(layout.frontScale, 5);
    }
  });

  it('keeps every visible card in front of the camera', () => {
    for (const layout of Object.values(ORBIT_LAYOUTS)) {
      const step = stepDegrees(9);
      const radius = orbitRadius(layout, step);
      const depth = orbitDepth(layout, radius);
      for (let offset = -4.5; offset <= 4.5; offset += 0.25) {
        const pose = cardPose(offset, step, 9);
        if (pose.opacity === 0) continue;
        const z = depth - radius * Math.cos((pose.angle * Math.PI) / 180);
        expect(z).toBeLessThan(layout.perspective);
      }
    }
  });

  it('hides cards whose projection falls outside the stage', () => {
    const layout = ORBIT_LAYOUTS.narrow;
    const step = stepDegrees(9);
    const radius = orbitRadius(layout, step);
    const depth = orbitDepth(layout, radius);
    const front = projectCard(layout, radius, depth, 0);
    expect(front.x).toBeCloseTo(0, 5);
    expect(front.scale).toBeCloseTo(layout.frontScale, 5);
    expect(front.onStage).toBe(true);
    expect(projectCard(layout, radius, depth, -step).x).toBeGreaterThan(0);
    expect(projectCard(layout, radius, depth, -4 * step).onStage).toBe(false);
  });

  it('puts later cards on the right and fades cards near the seam', () => {
    expect(cardPose(1, 20, 9).angle).toBe(-20);
    expect(cardPose(0, 20, 9).opacity).toBe(1);
    expect(cardPose(4.5, 10, 9).opacity).toBe(0);
    expect(cardPose(2, 24, 4).opacity).toBe(0);
    expect(cardPose(1.5, 24, 4).opacity).toBe(1);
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
