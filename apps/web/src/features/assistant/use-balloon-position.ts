import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import {
  choosePerch,
  overlapArea,
  type Box,
  type Obstacle,
  type Perch,
} from './balloon-perch';

const CONTROLS =
  '#content :is(button, input, select, textarea, [role="combobox"]), footer button';
const HIGHLIGHTS = '#content a, #content [data-may-avoid], footer a';
const SETTLE_MS = 200;
const FLIGHT_MS = 750;
const SCROLL_AWAY_PX = 24;

function readObstacles(selector: string, isControl: boolean): Obstacle[] {
  return [...document.querySelectorAll<HTMLElement>(selector)].flatMap(
    (element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      const isOnScreen =
        right > left &&
        bottom > 0 &&
        top < window.innerHeight &&
        right > window.innerWidth / 2;
      if (!isOnScreen || element.checkVisibility?.() === false) return [];
      return [{ left, top, right, bottom, isControl }];
    },
  );
}

export function coversControls(box: Box) {
  return readObstacles(CONTROLS, true).some(
    (control) => overlapArea(box, control) > 0,
  );
}

function measure(node: HTMLElement, lowGap: number, current?: Perch) {
  const viewport = {
    width: document.documentElement.clientWidth,
    height: window.innerHeight,
  };
  return choosePerch({
    viewport,
    size: { width: node.offsetWidth, height: node.offsetHeight },
    rightGap: Number.parseFloat(getComputedStyle(node).right) || 0,
    lowGap,
    obstacles: [
      ...readObstacles(CONTROLS, true),
      ...readObstacles(HIGHLIGHTS, false),
    ],
    current,
  });
}

function isBeingUsed(node: HTMLElement) {
  const isHovered =
    window.matchMedia('(hover: hover)').matches && node.matches(':hover');
  return isHovered || node.querySelector(':focus-visible') !== null;
}

type PositionOptions = {
  held: boolean;
  narrow: boolean;
  lowGap: number;
  pageKey: string;
};

export function useBalloonPosition(
  ref: RefObject<HTMLElement | null>,
  { held, narrow, lowGap, pageKey }: PositionOptions,
) {
  const [perch, setPerch] = useState<Perch | null>(null);
  const [isFlying, setIsFlying] = useState(false);
  const [isScrolledAway, setIsScrolledAway] = useState(false);

  const settle = useEffectEvent(() => {
    const node = ref.current;
    setIsScrolledAway(false);
    if (!node || held || isBeingUsed(node)) return;
    const next = measure(node, lowGap, perch ?? undefined);
    if (perch && next.y === perch.y && next.pose === perch.pose) return;
    setPerch(next);
    if (perch) setIsFlying(true);
  });

  const leaveWhileReading = useEffectEvent(() => {
    if (narrow && !held) setIsScrolledAway(true);
  });

  useEffect(() => {
    let timer = 0;
    let lastScroll = window.scrollY;
    const settleSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLE_MS);
    };
    const onScroll = () => {
      if (window.scrollY - lastScroll > SCROLL_AWAY_PX) leaveWhileReading();
      lastScroll = window.scrollY;
      settleSoon();
    };
    settleSoon();
    const content = document.getElementById('content');
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(settleSoon);
    if (content) observer?.observe(content);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', settleSoon);
    const node = ref.current;
    node?.addEventListener('pointerleave', settleSoon);
    node?.addEventListener('focusout', settleSoon);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', settleSoon);
      node?.removeEventListener('pointerleave', settleSoon);
      node?.removeEventListener('focusout', settleSoon);
    };
  }, [ref, held, pageKey]);

  useEffect(() => {
    if (!isFlying) return;
    const timer = window.setTimeout(() => setIsFlying(false), FLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [isFlying, perch]);

  return { perch, isFlying, isScrolledAway };
}
