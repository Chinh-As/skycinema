import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { cn } from '../../lib/utils';
import { useMotionPaused } from '../../theme/motion-preference';
import { useSkyMode } from '../../theme/sky-mode-context';
import { SkyObjects } from './sky-objects';

function usePageScroll(
  targetRef: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    if (!enabled) {
      target.style.removeProperty('--page-scroll');
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const root = document.documentElement;
      const range = Math.max(root.scrollHeight - window.innerHeight, 1);
      const progress = Math.min(Math.max(window.scrollY / range, 0), 1);
      target.style.setProperty('--page-scroll', progress.toFixed(4));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [targetRef, enabled]);
}

function ParallaxLayer({
  depth,
  children,
}: {
  depth: number;
  children: ReactNode;
}) {
  return (
    <div
      className="absolute inset-0"
      style={{ translate: `0 calc(var(--page-scroll, 0) * ${-depth}px)` }}
    >
      {children}
    </div>
  );
}

export function SkyBackdrop({ quiet = false }: { quiet?: boolean }) {
  const { mode } = useSkyMode();
  const reduced = useReducedMotion();
  const paused = useMotionPaused();
  const rootRef = useRef<HTMLDivElement>(null);

  usePageScroll(rootRef, !quiet && !reduced && !paused);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div className="absolute inset-0 bg-linear-to-b from-page-top to-page-bottom" />
      <picture>
        <source
          media="(min-width: 768px)"
          srcSet={`/images/hero/hero-${mode}-desktop-1280.webp`}
        />
        <img
          src={`/images/hero/hero-${mode}-mobile-720.webp`}
          alt=""
          decoding="async"
          fetchPriority="low"
          className="absolute inset-0 size-full scale-110 object-cover opacity-25 blur-2xl"
        />
      </picture>
      {!quiet && (
        <>
          <ParallaxLayer depth={40}>
            <img
              src="/images/sky/cloud-01.webp"
              alt=""
              decoding="async"
              className="sky-anim absolute top-[6%] left-[38%] w-[55%] opacity-30 motion-safe:animate-[backdrop-drift_200s_ease-in-out_infinite_alternate] md:w-[30%]"
            />
          </ParallaxLayer>
          <ParallaxLayer depth={110}>
            <img
              src="/images/sky/cloud-02.webp"
              alt=""
              decoding="async"
              className="sky-anim absolute top-[16%] -left-[18%] w-[70%] opacity-45 motion-safe:animate-[backdrop-drift_140s_ease-in-out_infinite_alternate] md:w-[40%]"
            />
          </ParallaxLayer>
        </>
      )}
      <div
        className={cn(
          'absolute inset-0',
          quiet ? 'bg-background/80' : 'bg-page-veil',
        )}
      />
      {!quiet && (
        <>
          <div className="sky-light absolute inset-0" />
          <ParallaxLayer depth={120}>
            <img
              src="/images/sky/cloud-03.webp"
              alt=""
              decoding="async"
              className="sky-anim absolute top-[60%] -right-[27%] w-[65%] opacity-85 motion-safe:animate-[sky-cloud-near_80s_ease-in-out_infinite_alternate] md:-right-[9%] md:w-[36%]"
            />
          </ParallaxLayer>
          <ParallaxLayer depth={70}>
            <SkyObjects mode={mode} />
          </ParallaxLayer>
        </>
      )}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,transparent_55%,rgb(16_47_80/0.08)_100%)]" />
      {!quiet && <div className="sky-reading-light absolute inset-0" />}
    </div>
  );
}
