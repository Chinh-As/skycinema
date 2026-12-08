export type OrbitLayout = {
  stageWidth: number;
  stageHeight: number;
  cardWidth: number;
  cardHeight: number;
  perspective: number;
  frontScale: number;
  gap: number;
};

export const ORBIT_LAYOUTS = {
  wide: {
    stageWidth: 1000,
    stageHeight: 400,
    cardWidth: 184,
    cardHeight: 276,
    perspective: 540,
    frontScale: 0.66,
    gap: 1.04,
  },
  narrow: {
    stageWidth: 520,
    stageHeight: 380,
    cardWidth: 190,
    cardHeight: 285,
    perspective: 500,
    frontScale: 0.85,
    gap: 1.12,
  },
} as const satisfies Record<string, OrbitLayout>;

export type OrbitLayoutName = keyof typeof ORBIT_LAYOUTS;

export const NARROW_BELOW_PX = 560;

const FULL_OPACITY_DEG = 58;
const HIDDEN_DEG = 82;

export function wrapIndex(index: number, count: number) {
  if (count <= 0) return 0;
  return ((index % count) + count) % count;
}

export function stepDegrees(count: number) {
  return Math.min(24, 168 / Math.max(count, 1));
}

export function signedOffset(index: number, position: number, count: number) {
  if (count <= 0) return 0;
  const offset = (((index - position) % count) + count) % count;
  return offset > count / 2 ? offset - count : offset;
}

export function targetFor(index: number, position: number, count: number) {
  return position + signedOffset(index, position, count);
}

export function orbitRadius(layout: OrbitLayout, step: number) {
  return (layout.cardWidth * layout.gap) / ((step * Math.PI) / 180);
}

export function orbitDepth(layout: OrbitLayout, radius: number) {
  return radius + layout.perspective - layout.perspective / layout.frontScale;
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1);
}

export type CardPose = {
  angle: number;
  opacity: number;
};

export function cardPose(
  offset: number,
  step: number,
  count: number,
): CardPose {
  const angle = -offset * step;
  const byAngle = clamp01(
    (HIDDEN_DEG - Math.abs(angle)) / (HIDDEN_DEG - FULL_OPACITY_DEG),
  );
  const bySeam = count > 1 ? clamp01((count / 2 - Math.abs(offset)) / 0.5) : 1;
  return { angle, opacity: byAngle * bySeam };
}

export function projectCard(
  layout: OrbitLayout,
  radius: number,
  depth: number,
  angle: number,
) {
  const theta = (angle * Math.PI) / 180;
  const z = depth - radius * Math.cos(theta);
  const scale = layout.perspective / (layout.perspective - z);
  const x = -radius * Math.sin(theta) * scale;
  const halfWidth = (layout.cardWidth * scale) / 2;
  return {
    scale,
    x,
    onStage: Math.abs(x) - halfWidth < layout.stageWidth / 2,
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
