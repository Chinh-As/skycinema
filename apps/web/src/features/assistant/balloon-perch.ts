export type Box = { left: number; top: number; right: number; bottom: number };
export type Obstacle = Box & { isControl: boolean };
export type PerchPose = 'free' | 'tucked' | 'hidden';
export type Perch = { y: number; pose: PerchPose };

type PerchInput = {
  viewport: { width: number; height: number };
  size: { width: number; height: number };
  rightGap: number;
  lowGap: number;
  obstacles: Obstacle[];
  current?: Perch;
};

const HEADER_HEIGHT = 80;
const BODY_INSET = 8;
export const TUCKED_VISIBLE = 0.68;

export function overlapArea(a: Box, b: Box) {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

export function perchSlots({
  viewport,
  size,
  lowGap,
}: Pick<PerchInput, 'viewport' | 'size' | 'lowGap'>) {
  const lowest = viewport.height - lowGap - size.height;
  const centredAt = (ratio: number) =>
    Math.round(
      Math.max(
        HEADER_HEIGHT,
        Math.min(viewport.height * ratio - size.height / 2, lowest),
      ),
    );
  return [...new Set([centredAt(2 / 3), centredAt(1 / 2), centredAt(1)])];
}

export function choosePerch(input: PerchInput): Perch {
  const { viewport, size, rightGap, obstacles, current } = input;
  const slots = perchSlots(input);
  const bodyAt = (y: number, left: number, right: number): Box => ({
    left: left + BODY_INSET,
    right,
    top: y + BODY_INSET,
    bottom: y + size.height - BODY_INSET,
  });

  const right = viewport.width - rightGap;
  const isFree = (y: number) => {
    const body = bodyAt(y, right - size.width, right - BODY_INSET);
    return obstacles.every((obstacle) => overlapArea(body, obstacle) === 0);
  };
  const [home = 0, ...others] = slots;
  const stay =
    current?.pose === 'free' && slots.includes(current.y) ? [current.y] : [];
  const free = [home, ...stay, ...others].find(isFree);
  if (free !== undefined) return { y: free, pose: 'free' };

  const covered = slots.map((y) => {
    const body = bodyAt(
      y,
      viewport.width - size.width * TUCKED_VISIBLE,
      viewport.width,
    );
    const area = (items: Obstacle[]) =>
      items.reduce((sum, item) => sum + overlapArea(body, item), 0);
    return {
      y,
      controls: area(obstacles.filter((item) => item.isControl)),
      total: area(obstacles),
    };
  });
  const best = covered.reduce((least, slot) =>
    slot.controls < least.controls ||
    (slot.controls === least.controls && slot.total < least.total)
      ? slot
      : least,
  );
  return { y: best.y, pose: best.controls > 0 ? 'hidden' : 'tucked' };
}
