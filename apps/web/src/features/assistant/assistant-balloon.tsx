import {
  useEffect,
  useRef,
  type CSSProperties,
  type Ref,
  type RefObject,
} from 'react';
import { useLocation } from 'react-router-dom';
import { useMediaQuery } from '../../hooks/use-media-query';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { cn } from '../../lib/utils';
import { AssistantInvite } from './assistant-invite';
import type { AssistantPage } from './assistant-pages';
import { useAssistantInvite } from './use-assistant-invite';
import { useBalloonPosition } from './use-balloon-position';

export type BalloonPhase = 'rest' | 'launch' | 'away' | 'return';

const STIFFNESS = 60;
const DAMPING = 9;
const IMPULSE = 5;
const MAX_VELOCITY = 900;
const MAX_OFFSET = 36;
const MAX_TILT = 7;
const TILT_PER_VELOCITY = 0.02;
const IGNORE_JUMP_PX = 400;

function clamp(value: number, limit: number) {
  return Math.min(Math.max(value, -limit), limit);
}

function useBalloonDrift(
  ref: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return;

    let frame = 0;
    let offset = 0;
    let velocity = 0;
    let lastTime = 0;
    let lastScroll = window.scrollY;

    const step = (time: number) => {
      const dt = lastTime ? Math.min((time - lastTime) / 1000, 1 / 30) : 1 / 60;
      lastTime = time;
      velocity += (-STIFFNESS * offset - DAMPING * velocity) * dt;
      offset = clamp(offset + velocity * dt, MAX_OFFSET);

      if (Math.abs(offset) < 0.1 && Math.abs(velocity) < 0.5) {
        offset = 0;
        velocity = 0;
        lastTime = 0;
        frame = 0;
        node.style.transform = '';
        return;
      }
      const tilt = clamp(velocity * TILT_PER_VELOCITY, MAX_TILT);
      node.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
      frame = window.requestAnimationFrame(step);
    };

    const onScroll = () => {
      const scroll = window.scrollY;
      const delta = scroll - lastScroll;
      lastScroll = scroll;
      if (Math.abs(delta) > IGNORE_JUMP_PX) return;
      velocity = clamp(velocity - delta * IMPULSE, MAX_VELOCITY);
      if (!frame) frame = window.requestAnimationFrame(step);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      node.style.transform = '';
    };
  }, [ref, enabled]);
}

export function MayBalloon({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('may-balloon block', className)} />
  );
}

const LOW_GAP = 24;
const SEAT_BAR_LOW_GAP = 128;

type AssistantBalloonProps = {
  page: AssistantPage;
  phase: BalloonPhase;
  expanded: boolean;
  controlsId: string | undefined;
  onActivate: () => void;
  onIntent: () => void;
  ref?: Ref<HTMLButtonElement>;
};

export function AssistantBalloon({
  page,
  phase,
  expanded,
  controlsId,
  onActivate,
  onIntent,
  ref,
}: AssistantBalloonProps) {
  const reduced = useReducedMotion();
  const narrow = !useMediaQuery('(min-width: 640px)');
  const hasSideSummary = useMediaQuery('(min-width: 1024px)');
  const hasSeatBar = page.id === 'seats';
  const { pathname } = useLocation();
  const launcherRef = useRef<HTMLDivElement>(null);
  const driftRef = useRef<HTMLDivElement>(null);
  const isResting = phase === 'rest' || phase === 'return';
  const invite = useAssistantInvite(launcherRef, {
    page,
    narrow,
    blocked: !isResting,
  });
  const isInviting = invite.text !== null;
  const { perch, isFlying, isScrolledAway } = useBalloonPosition(launcherRef, {
    held: !isResting || isInviting,
    narrow,
    lowGap: hasSeatBar && !hasSideSummary ? SEAT_BAR_LOW_GAP : LOW_GAP,
    pageKey: pathname,
  });
  useBalloonDrift(driftRef, !reduced && phase !== 'away');

  const pose = perch?.pose ?? 'free';
  const isAway = pose === 'hidden' || (isScrolledAway && !isInviting);

  const activate = () => {
    invite.accept();
    onActivate();
  };

  return (
    <div
      ref={launcherRef}
      data-phase={phase}
      data-pose={isAway ? 'hidden' : pose}
      data-flying={isFlying || undefined}
      style={
        perch ? ({ '--may-y': `${perch.y}px` } as CSSProperties) : undefined
      }
      className={cn(
        'assistant-balloon group/launcher pointer-events-none fixed top-0 z-30 h-[88px] w-[66px] sm:h-28 sm:w-[84px]',
        phase === 'away' && 'invisible',
      )}
    >
      {invite.text && pose !== 'hidden' && (
        <AssistantInvite
          text={invite.text}
          onOpen={activate}
          onDismiss={invite.mute}
        />
      )}
      <div className="may-tilt size-full">
        <div
          ref={driftRef}
          className="size-full origin-[50%_35%] will-change-transform"
        >
          <div className="size-full group-data-[phase=launch]/launcher:animate-[balloon-launch_420ms_ease-in_forwards] motion-safe:group-data-[phase=return]/launcher:animate-[balloon-return_360ms_ease-out]">
            <button
              ref={ref}
              type="button"
              aria-label="Hỏi Mây, trợ lý SkyCinema"
              aria-haspopup="dialog"
              aria-expanded={expanded}
              aria-controls={controlsId}
              onClick={activate}
              onPointerEnter={onIntent}
              onFocus={onIntent}
              className="group/balloon pointer-events-auto relative block size-full rounded-panel transition-[translate] duration-300 ease-out motion-safe:hover:-translate-y-1.5 motion-safe:focus-visible:-translate-y-1.5"
            >
              {!isInviting && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-full bottom-[24%] mr-1 rounded-full bg-navy px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white opacity-0 shadow-float transition-opacity duration-200 group-hover/balloon:opacity-100 group-focus-visible/balloon:opacity-100"
                >
                  Hỏi Mây
                </span>
              )}
              <span className="relative block size-full motion-safe:animate-[balloon-bob_4.8s_ease-in-out_infinite]">
                <MayBalloon className="size-full" />
                <span aria-hidden="true" className="may-burner" />
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
