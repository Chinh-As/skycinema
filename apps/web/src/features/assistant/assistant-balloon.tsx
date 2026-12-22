import { useEffect, useRef, type Ref, type RefObject } from 'react';
import { useMatch } from 'react-router-dom';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { cn } from '../../lib/utils';

export type BalloonPhase = 'rest' | 'launch' | 'away' | 'return';

const ENVELOPE =
  'M28 2C41.3 2 52 12.7 52 26c0 11-7 18.5-14 24.5L35 54H21l-3-3.5C11 44.5 4 37 4 26 4 12.7 14.7 2 28 2Z';
const GORE_LEFT = 'M28 2C15 6 10 30 21 54h4.5C20 34 22 8 28 2Z';
const GORE_RIGHT = 'M28 2c13 4 18 28 7 52h-4.5C36 34 34 8 28 2Z';
const GORE_CENTER = 'M28 2c-6 6-8 32-2.5 52h5C36 34 34 8 28 2Z';
const FLAME_OUTER =
  'M28 45c2.6 3.4 3.6 6.4 3 8.8-.4 1.7-1.6 2.9-3 2.9s-2.6-1.2-3-2.9c-.6-2.4.4-5.4 3-8.8Z';
const FLAME_INNER =
  'M28 49.5c1.3 1.8 1.8 3.4 1.5 4.6-.2.9-.8 1.5-1.5 1.5s-1.3-.6-1.5-1.5c-.3-1.2.2-2.8 1.5-4.6Z';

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

function BalloonArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 56 76"
      aria-hidden="true"
      className={cn(
        'overflow-visible drop-shadow-[0_6px_8px_rgb(16_47_80/0.28)]',
        className,
      )}
    >
      <defs>
        <clipPath id="assistant-balloon-envelope">
          <path d={ENVELOPE} />
        </clipPath>
      </defs>
      <g clipPath="url(#assistant-balloon-envelope)">
        <path
          d={ENVELOPE}
          className="fill-white dawn:fill-[#fff4e6] dusk:fill-[#fbe3d2]"
        />
        <path
          d={GORE_LEFT}
          className="fill-[#8cc3e0] dawn:fill-[#f0a98a] dusk:fill-[#df7c4e]"
        />
        <path
          d={GORE_RIGHT}
          className="fill-[#8cc3e0] dawn:fill-[#f0a98a] dusk:fill-[#df7c4e]"
        />
        <path
          d={GORE_CENTER}
          className="fill-[#155781] dawn:fill-[#ae582f] dusk:fill-[#4a3f7a]"
        />
        <ellipse
          cx="16"
          cy="18"
          rx="3.5"
          ry="7"
          transform="rotate(-24 16 18)"
          className="fill-white/45"
        />
      </g>
      <path
        d={ENVELOPE}
        className="fill-none stroke-navy"
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
      <g className="origin-[28px_57px] scale-0 opacity-0 transition-[scale,opacity] duration-200 ease-out group-hover/balloon:scale-100 group-hover/balloon:opacity-100 group-focus-visible/balloon:scale-100 group-focus-visible/balloon:opacity-100 group-data-[phase=launch]/launcher:scale-[1.7] group-data-[phase=launch]/launcher:opacity-100 motion-reduce:hidden">
        <g className="origin-[28px_57px] group-hover/balloon:animate-[balloon-flame_180ms_ease-in-out_infinite_alternate] group-focus-visible/balloon:animate-[balloon-flame_180ms_ease-in-out_infinite_alternate] group-data-[phase=launch]/launcher:animate-[balloon-flame_120ms_ease-in-out_infinite_alternate]">
          <path d={FLAME_OUTER} className="fill-[#f59e0b]" />
          <path d={FLAME_INNER} className="fill-[#fde68a]" />
        </g>
      </g>
      <rect
        x="20"
        y="52.5"
        width="16"
        height="3"
        rx="1.2"
        className="fill-navy"
      />
      <path
        d="M21.5 55.5 23.5 65M34.5 55.5 32.5 65"
        className="fill-none stroke-navy"
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <rect
        x="25.5"
        y="57"
        width="5"
        height="2.4"
        rx="0.8"
        className="fill-navy"
      />
      <path
        d="M21.5 64.5h13a1 1 0 0 1 1 1v.8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-.8a1 1 0 0 1 1-1Z"
        className="fill-[#7a4e2e]"
      />
      <path
        d="M22.3 67.3h11.4l-1.3 6.2a1.4 1.4 0 0 1-1.4 1.1h-6a1.4 1.4 0 0 1-1.4-1.1Z"
        className="fill-[#9a6b45] stroke-navy"
        strokeWidth={0.6}
      />
    </svg>
  );
}

export function BalloonGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('size-7 shrink-0', className)}
    >
      <path d="M12 2.5a7 7 0 0 1 7 7c0 3.6-2.6 6-4.4 7.6L14 18h-4l-.6-.9C7.6 15.5 5 13.1 5 9.5a7 7 0 0 1 7-7Z" />
      <path d="M12 2.5c-2 2.2-2.6 9.6-1.2 15.5M12 2.5c2 2.2 2.6 9.6 1.2 15.5" />
      <path d="M10 18l.6 2.5M14 18l-.6 2.5M10 21.5h4" />
    </svg>
  );
}

type AssistantBalloonProps = {
  phase: BalloonPhase;
  expanded: boolean;
  controlsId: string | undefined;
  onActivate: () => void;
  onIntent: () => void;
  ref?: Ref<HTMLButtonElement>;
};

export function AssistantBalloon({
  phase,
  expanded,
  controlsId,
  onActivate,
  onIntent,
  ref,
}: AssistantBalloonProps) {
  const reduced = useReducedMotion();
  const hasSeatBar = useMatch('/showtimes/:showtimeId/seats');
  const driftRef = useRef<HTMLDivElement>(null);
  useBalloonDrift(driftRef, !reduced && phase !== 'away');

  return (
    <div
      data-phase={phase}
      className={cn(
        'group/launcher pointer-events-none fixed right-3 z-30 sm:right-6 lg:right-10',
        // Leave room for the fixed booking actions and the balloon's vertical drift.
        hasSeatBar ? 'bottom-32 lg:bottom-6' : 'bottom-3 sm:bottom-6',
        phase === 'away' && 'invisible',
      )}
    >
      <div ref={driftRef} className="origin-[50%_35%] will-change-transform">
        <div className="group-data-[phase=launch]/launcher:animate-[balloon-launch_420ms_ease-in_forwards] motion-safe:group-data-[phase=return]/launcher:animate-[balloon-return_360ms_ease-out]">
          <button
            ref={ref}
            type="button"
            aria-label="Hỏi Mây, trợ lý SkyCinema"
            aria-haspopup="dialog"
            aria-expanded={expanded}
            aria-controls={controlsId}
            onClick={onActivate}
            onPointerEnter={onIntent}
            onFocus={onIntent}
            className="group/balloon pointer-events-auto relative flex h-[66px] w-14 items-end justify-center rounded-panel transition-[translate] duration-300 ease-out motion-safe:hover:-translate-y-1.5 motion-safe:focus-visible:-translate-y-1.5 sm:h-[76px] sm:w-16"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-full mr-2 -translate-y-1/2 rounded-full bg-navy px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white opacity-0 shadow-float transition-opacity duration-200 group-hover/balloon:opacity-100 group-focus-visible/balloon:opacity-100"
            >
              Hỏi Mây
            </span>
            <span className="block size-full motion-safe:animate-[balloon-bob_4.8s_ease-in-out_infinite]">
              <BalloonArt className="size-full" />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
