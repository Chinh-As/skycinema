import { Pause, Play } from 'lucide-react';
import {
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import {
  setMotionPaused,
  useMotionPaused,
} from '../../theme/motion-preference';
import {
  SKY_MODES,
  useSkyMode,
  type SkyMode,
} from '../../theme/sky-mode-context';
import { SkyParticles } from './sky-particles';

const WIDE_QUERY = '(min-width: 768px)';

export function heroWideSrcSet(mode: SkyMode) {
  return [1280, 1920, 2560]
    .map((width) => `/images/hero/hero-${mode}-desktop-${width}.webp ${width}w`)
    .join(', ');
}

export function heroNarrowSrcSet(mode: SkyMode) {
  return [720, 1086]
    .map((width) => `/images/hero/hero-${mode}-mobile-${width}.webp ${width}w`)
    .join(', ');
}

function usePrefetchOtherSkies(mode: SkyMode) {
  const initialMode = useRef(mode);

  useEffect(() => {
    const prefetch = () => {
      const wide = window.matchMedia(WIDE_QUERY).matches;
      for (const other of SKY_MODES) {
        if (other === initialMode.current) continue;
        const image = new Image();
        image.sizes = '100vw';
        image.srcset = wide ? heroWideSrcSet(other) : heroNarrowSrcSet(other);
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(prefetch, { timeout: 5000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(prefetch, 3000);
    return () => window.clearTimeout(timer);
  }, []);
}

function useHeroScroll(
  heroRef: RefObject<HTMLElement | null>,
  reduced: boolean,
) {
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof IntersectionObserver === 'undefined') return;

    let frame = 0;
    let visible = true;

    const update = () => {
      frame = 0;
      const rect = hero.getBoundingClientRect();
      const progress = Math.min(Math.max(-rect.top / rect.height, 0), 1);
      hero.style.setProperty('--hero-scroll', progress.toFixed(3));
    };

    const onScroll = () => {
      if (!visible || frame) return;
      frame = window.requestAnimationFrame(update);
    };

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      visible = entry.isIntersecting;
      hero.dataset.heroPaused = String(!visible);
      if (visible && !reduced) onScroll();
    });
    observer.observe(hero);

    if (!reduced) {
      window.addEventListener('scroll', onScroll, { passive: true });
    } else {
      hero.style.removeProperty('--hero-scroll');
    }

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [heroRef, reduced]);
}

function DepthLayer({
  depth,
  children,
}: {
  depth: number;
  children: ReactNode;
}) {
  const style: CSSProperties = {
    translate: `0 calc(var(--hero-scroll, 0) * ${-depth}px)`,
  };
  return (
    <div className="absolute inset-0" style={style}>
      {children}
    </div>
  );
}

type HeroSkyProps = {
  labelledBy: string;
  children: ReactNode;
};

export function HeroSky({ labelledBy, children }: HeroSkyProps) {
  const paused = useMotionPaused();
  const { mode } = useSkyMode();
  const reduced = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);

  usePrefetchOtherSkies(mode);
  useHeroScroll(heroRef, reduced || paused);

  return (
    <section
      ref={heroRef}
      aria-labelledby={labelledBy}
      className="relative isolate h-[440px] overflow-hidden max-lg:[mask-image:linear-gradient(to_bottom,black_82%,transparent)] bg-linear-to-b from-[#3f7fae] to-[#d4e8f2] md:h-[380px] lg:mx-5 lg:mt-4 lg:h-[440px] lg:rounded-[28px] xl:h-[500px] lg:shadow-float dawn:from-[#5b5d97] dawn:to-[#f2c4a8] dusk:from-[#26244a] dusk:to-[#df7c4e]"
    >
      <picture>
        <source
          media={WIDE_QUERY}
          sizes="100vw"
          srcSet={heroWideSrcSet(mode)}
        />
        <img
          src={`/images/hero/hero-${mode}-mobile-720.webp`}
          srcSet={heroNarrowSrcSet(mode)}
          sizes="100vw"
          alt=""
          fetchPriority="high"
          decoding="async"
          className="hero-anim absolute inset-0 -z-20 size-full origin-[70%_45%] object-cover object-[center_70%] motion-safe:animate-[hero-zoom_10s_ease-out_forwards] md:object-[center_60%]"
        />
      </picture>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <DepthLayer depth={4}>
          <img
            src="/images/sky/cloud-01.webp"
            alt=""
            decoding="async"
            className="hero-anim absolute top-[47%] left-[40%] w-[62%] opacity-20 motion-safe:animate-[hero-drift-far_80s_ease-in-out_infinite_alternate] md:top-[15%] md:left-[40%] md:w-[28%] md:opacity-25"
          />
          <span className="hero-anim absolute top-[21%] left-[47%] hidden h-px w-[16%] origin-left -rotate-[8deg] bg-linear-to-r from-white/0 via-white/70 to-white opacity-0 motion-safe:animate-[hero-contrail_28s_linear_2s_infinite] md:block" />
        </DepthLayer>

        <DepthLayer depth={8}>
          <img
            src="/images/sky/cloud-02.webp"
            alt=""
            decoding="async"
            className="hero-anim absolute top-[62%] -left-[14%] w-[55%] opacity-30 motion-safe:animate-[hero-drift-mid_55s_ease-in-out_infinite_alternate] md:top-[56%] md:left-[20%] md:w-[24%] md:opacity-40"
          />
          <img
            src="/images/sky/birds.webp"
            alt=""
            decoding="async"
            className="hero-anim absolute top-[57%] left-[6%] w-[24%] opacity-0 motion-safe:animate-[hero-birds_42s_linear_6s_infinite] md:top-[60%] md:left-[30%] md:w-[10%]"
          />
          <SkyParticles />
        </DepthLayer>

        <DepthLayer depth={14}>
          <img
            src="/images/sky/cloud-03.webp"
            alt=""
            decoding="async"
            className="hero-anim absolute -bottom-[12%] -left-[10%] w-[70%] opacity-90 motion-safe:animate-[hero-part-left_1s_cubic-bezier(0.22,1,0.36,1)] md:w-[46%]"
          />
          <img
            src="/images/sky/cloud-03.webp"
            alt=""
            decoding="async"
            className="hero-anim absolute -right-[10%] -bottom-[12%] w-[70%] -scale-x-100 opacity-90 motion-safe:animate-[hero-part-right_1s_cubic-bezier(0.22,1,0.36,1)] md:w-[46%]"
          />
        </DepthLayer>

        <div className="absolute inset-x-0 top-0 h-[62%] bg-linear-to-b from-navy/45 via-navy/15 to-transparent md:hidden" />
        <div className="absolute inset-y-0 left-0 hidden w-[60%] bg-linear-to-r from-navy/40 via-navy/10 to-transparent md:block" />
      </div>

      <div className="page-container surface-dark flex h-full flex-col justify-center pt-[72px] pb-10 lg:pt-0 lg:pb-0">
        {children}
      </div>

      {!reduced && (
        <button
          type="button"
          onClick={() => setMotionPaused(!paused)}
          aria-pressed={paused}
          aria-label="Tạm dừng hiệu ứng chuyển động"
          className="absolute bottom-5 left-4 inline-flex size-10 items-center justify-center rounded-full bg-navy/55 text-cream ring-1 ring-white/20 backdrop-blur transition-colors duration-150 hover:bg-navy/75 md:left-8 lg:bottom-5 lg:left-5"
        >
          {paused ? (
            <Play aria-hidden="true" className="size-4" />
          ) : (
            <Pause aria-hidden="true" className="size-4" />
          )}
        </button>
      )}
    </section>
  );
}
