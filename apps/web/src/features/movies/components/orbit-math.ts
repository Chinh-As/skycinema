export type CardPose = {
  x: number;
  scale: number;
  tilt: number;
  opacity: number;
};

const POSES = [
  { x: 0, scale: 1, tilt: 0 },
  { x: 0.941, scale: 0.8, tilt: 8 },
  { x: 1.786, scale: 0.84, tilt: 16 },
  { x: 2.646, scale: 0.9, tilt: 24 },
  { x: 3.53, scale: 0.96, tilt: 32 },
] as const;

export const ORBIT_SIDE_CARDS = 3;
export const ORBIT_SPACING = 0.9;

const FADE_CARDS = 0.6;

export function wrapIndex(index: number, count: number) {
  if (count <= 0) return 0;
  return ((index % count) + count) % count;
}

export function signedOffset(index: number, position: number, count: number) {
  if (count <= 0) return 0;
  const offset = (((index - position) % count) + count) % count;
  return offset > count / 2 ? offset - count : offset;
}

export function targetFor(index: number, position: number, count: number) {
  return position + signedOffset(index, position, count);
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1);
}

export function cardPose(offset: number, count: number): CardPose {
  const distance = Math.min(Math.abs(offset), POSES.length - 1);
  const side = Math.sign(offset);
  const from = POSES[Math.floor(distance)] ?? POSES[0];
  const to = POSES[Math.ceil(distance)] ?? from;
  const progress = distance - Math.floor(distance);
  const between = (start: number, end: number) =>
    start + (end - start) * progress;

  const byDistance = clamp01(
    1 - (Math.abs(offset) - ORBIT_SIDE_CARDS) / FADE_CARDS,
  );
  const bySeam = count > 1 ? clamp01((count / 2 - Math.abs(offset)) / 0.5) : 1;

  return {
    x: side * between(from.x, to.x),
    scale: between(from.scale, to.scale),
    tilt: -side * between(from.tilt, to.tilt),
    opacity: byDistance * bySeam,
  };
}

export function easeOutCubic(t: number) {
  const clamped = clamp01(t);
  return 1 - (1 - clamped) ** 3;
}

export function introProgress(
  elapsedMs: number,
  offset: number,
  durationMs: number,
) {
  const stagger = 45;
  const spread = durationMs - 4 * stagger;
  return clamp01(
    (elapsedMs - Math.min(Math.abs(offset), 4) * stagger) / spread,
  );
}
