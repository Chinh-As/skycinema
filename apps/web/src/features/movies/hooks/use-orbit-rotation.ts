import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { easeOutCubic, targetFor, wrapIndex } from '../components/orbit-math';

export const ORBIT_TWEEN_MS = 700;
export const ORBIT_INTRO_MS = 700;
const DRAG_THRESHOLD_PX = 6;
const FLICK_MS = 160;
const MAX_FLICK_CARDS = 2;

export type OrbitRender = (
  position: number,
  introElapsed: number | null,
) => void;

type Options = {
  count: number;
  reduced: boolean;
  playIntro: boolean;
  pxPerCard: () => number;
  render: OrbitRender;
};

type Tween = { from: number; to: number; start: number };

type Drag = {
  pointerId: number;
  startX: number;
  startPosition: number;
  lastX: number;
  lastTime: number;
  velocity: number;
  moved: boolean;
};

export function useOrbitRotation({
  count,
  reduced,
  playIntro,
  pxPerCard,
  render,
}: Options) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragging, setDragging] = useState(false);

  const position = useRef(0);
  const tween = useRef<Tween | null>(null);
  const introStart = useRef<number | null>(null);
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const renderRef = useRef(render);
  const tickRef = useRef<(now: number) => void>(() => undefined);

  const schedule = useCallback(() => {
    if (!frame.current) {
      frame.current = requestAnimationFrame((now) => tickRef.current(now));
    }
  }, []);

  useLayoutEffect(() => {
    tickRef.current = (now: number) => {
      frame.current = 0;
      let running = false;

      const current = tween.current;
      if (current) {
        const progress = (now - current.start) / ORBIT_TWEEN_MS;
        if (progress >= 1) {
          position.current = current.to;
          tween.current = null;
        } else {
          position.current =
            current.from + (current.to - current.from) * easeOutCubic(progress);
          running = true;
        }
      }

      let introElapsed: number | null = null;
      if (introStart.current !== null) {
        introElapsed = Math.max(now - introStart.current, 0);
        if (introElapsed >= ORBIT_INTRO_MS) {
          introStart.current = null;
          introElapsed = null;
        } else {
          running = true;
        }
      }

      renderRef.current(position.current, introElapsed);
      if (running) schedule();
    };
  }, [schedule]);

  useLayoutEffect(() => {
    renderRef.current = render;
    render(position.current, introStart.current === null ? null : 0);
    if (introStart.current !== null) schedule();
  }, [render, schedule]);

  useLayoutEffect(() => {
    if (!playIntro || reduced) return;
    introStart.current = performance.now();
    renderRef.current(position.current, 0);
    schedule();
  }, [playIntro, reduced, schedule]);

  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  const currentTarget = useCallback(
    () => tween.current?.to ?? Math.round(position.current),
    [],
  );

  const moveTo = useCallback(
    (target: number) => {
      setActiveIndex(wrapIndex(Math.round(target), count));
      if (reduced) {
        tween.current = null;
        position.current = target;
        renderRef.current(target, null);
        return;
      }
      tween.current = {
        from: position.current,
        to: target,
        start: performance.now(),
      };
      schedule();
    },
    [count, reduced, schedule],
  );

  const step = useCallback(
    (delta: number) => {
      if (count < 2) return;
      moveTo(currentTarget() + delta);
    },
    [count, currentTarget, moveTo],
  );

  const goTo = useCallback(
    (index: number) => {
      if (count < 2) return;
      moveTo(targetFor(index, currentTarget(), count));
    },
    [count, currentTarget, moveTo],
  );

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    suppressClick.current = false;
    if (event.button !== 0 || count < 2) return;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startPosition: position.current,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocity: 0,
      moved: false,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const deltaX = event.clientX - current.startX;
    if (!current.moved) {
      if (Math.abs(deltaX) < DRAG_THRESHOLD_PX) return;
      current.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      tween.current = null;
      introStart.current = null;
      setDragging(true);
    }
    const spacing = Math.max(pxPerCard(), 1);
    const elapsed = event.timeStamp - current.lastTime;
    if (elapsed > 0) {
      current.velocity = -(event.clientX - current.lastX) / spacing / elapsed;
    }
    current.lastX = event.clientX;
    current.lastTime = event.timeStamp;
    position.current = current.startPosition - deltaX / spacing;
    schedule();
  }

  function endDrag(event: PointerEvent<HTMLElement>, cancelled: boolean) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    drag.current = null;
    if (!current.moved) return;
    setDragging(false);
    suppressClick.current = !cancelled;
    const resting = Math.round(position.current);
    const flung = Math.round(position.current + current.velocity * FLICK_MS);
    const target = Math.min(
      Math.max(flung, resting - MAX_FLICK_CARDS),
      resting + MAX_FLICK_CARDS,
    );
    moveTo(target);
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return {
    activeIndex,
    dragging,
    step,
    goTo,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: PointerEvent<HTMLElement>) => endDrag(event, false),
      onPointerCancel: (event: PointerEvent<HTMLElement>) =>
        endDrag(event, true),
      onClickCapture,
    },
  };
}
