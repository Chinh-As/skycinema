import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { Sunlit } from '../../../components/sky/sunlit';
import { Button } from '../../../components/ui/button';
import { useDemoState } from '../../../hooks/use-demo-state';
import { usePageVisible } from '../../../hooks/use-page-visible';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { cn } from '../../../lib/utils';
import { useFeaturedMovies } from '../hooks/use-movies';
import {
  ORBIT_INTRO_MS,
  useOrbitRotation,
  type OrbitRender,
} from '../hooks/use-orbit-rotation';
import type { MovieDetail } from '../types';
import { FEATURED_PANEL_CLASS, FeaturedPanel } from './featured-panel';
import {
  ORBIT_SPACING,
  cardPose,
  easeOutCubic,
  introProgress,
  signedOffset,
} from './orbit-math';
import { Poster } from './poster';
import { TrailerDialog } from './trailer-dialog';

const AUTOPLAY_MS = 5000;
const INTRO_SESSION_KEY = 'skycinema.orbit-intro';
const EAGER_RANGE = 3;

const STAGE_CLASS = 'relative left-1/2 w-screen -translate-x-1/2';

const FRAME_CLASS = 'relative h-(--orbit-height) overflow-x-clip';

const ARROW_CLASS =
  'absolute top-1/2 z-10 size-11 -translate-y-1/2 rounded-full border border-white/50 bg-navy/70 text-white hover:border-white hover:bg-navy hover:text-white lg:size-12';

type PosterOrbitProps = {
  className?: string;
};

function readIntroPending() {
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) === null;
  } catch {
    return false;
  }
}

function OrbitTitle({ id }: { id: string }) {
  return (
    <h2
      id={id}
      className="flex h-(--orbit-title) items-center justify-center font-display text-2xl leading-none text-foreground [text-shadow:0_0_4px_var(--background),0_0_14px_var(--background),0_0_26px_var(--background)] md:text-[28px]"
    >
      Phim nổi bật
    </h2>
  );
}

function Shell({
  titleId,
  className,
  children,
}: {
  titleId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={titleId} className={className}>
      <OrbitTitle id={titleId} />
      {children}
    </section>
  );
}

export function PosterOrbit({ className }: PosterOrbitProps) {
  const titleId = useId();
  const { state: demoState } = useDemoState();
  const query = useFeaturedMovies({ demoState });

  if (query.isPending) {
    return (
      <Shell titleId={titleId} className={className}>
        <div role="status">
          <span className="sr-only">Đang tải phim nổi bật</span>
          <div className={cn(STAGE_CLASS, FRAME_CLASS, 'flex justify-center')}>
            <div className="skeleton aspect-2/3 h-full rounded-poster opacity-40" />
          </div>
          <div className={cn(FEATURED_PANEL_CLASS, 'skeleton mt-5')} />
        </div>
      </Shell>
    );
  }

  if (query.isError) {
    return (
      <Shell titleId={titleId} className={className}>
        <div className="flex flex-col items-center gap-3 pt-2 text-center">
          <p className="text-base text-foreground">
            Chưa tải được phim nổi bật.
          </p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        </div>
      </Shell>
    );
  }

  if (query.data.length === 0) return null;

  return (
    <OrbitView movies={query.data} titleId={titleId} className={className} />
  );
}

type OrbitViewProps = PosterOrbitProps & {
  movies: MovieDetail[];
  titleId: string;
};

function OrbitView({ movies, titleId, className }: OrbitViewProps) {
  const count = movies.length;
  const reduced = useReducedMotion();
  const pageVisible = usePageVisible();

  const [paused, setPaused] = useState(false);
  const [playIntro] = useState(readIntroPending);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(true);
  const [trailerMovie, setTrailerMovie] = useState<MovieDetail | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  const render = useCallback<OrbitRender>(
    (position, introElapsed) => {
      cardRefs.current.forEach((node, index) => {
        if (!node) return;
        const offset = signedOffset(index, position, count);
        const intro =
          introElapsed === null
            ? 1
            : introProgress(introElapsed, offset, ORBIT_INTRO_MS);
        const { x, scale, tilt } = cardPose(
          offset * easeOutCubic(intro),
          count,
        );
        const opacity =
          cardPose(offset, count).opacity * Math.min(intro * 1.6, 1);
        node.style.transform = `translate(${(x * 100 - 50).toFixed(2)}%, -50%) perspective(calc(var(--orbit-card) * 2.4)) rotateY(${tilt.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
        node.style.opacity = opacity.toFixed(3);
        node.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
        node.style.zIndex = String(100 - Math.round(Math.abs(offset) * 10));
      });
    },
    [count],
  );

  const pxPerCard = useCallback(
    () => (cardRefs.current[0]?.offsetWidth ?? 0) * ORBIT_SPACING,
    [],
  );

  const { activeIndex, dragging, step, goTo, dragHandlers } = useOrbitRotation({
    count,
    reduced,
    playIntro,
    pxPerCard,
    render,
  });

  useEffect(() => {
    if (!playIntro) return;
    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      return;
    }
  }, [playIntro]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setInView(entry.isIntersecting);
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const autoplay =
    !paused &&
    !reduced &&
    !hovered &&
    !focused &&
    !dragging &&
    !trailerOpen &&
    inView &&
    pageVisible &&
    count > 1;

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    }
  }

  const active = movies[activeIndex] ?? movies[0];
  if (!active) return null;

  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <section
        ref={sectionRef}
        aria-roledescription="carousel"
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') setHovered(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setHovered(false);
        }}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setFocused(false);
        }}
        className={className}
      >
        <OrbitTitle id={titleId} />

        <div className={STAGE_CLASS}>
          {count > 1 && (
            <Button
              variant="ghost"
              size="icon"
              className={cn(ARROW_CLASS, 'left-3 xl:left-5')}
              onClick={() => step(-1)}
              aria-label="Phim nổi bật trước"
            >
              <ChevronLeft aria-hidden="true" className="size-5!" />
            </Button>
          )}
          <div
            {...dragHandlers}
            onDragStart={(event) => event.preventDefault()}
            className={cn(
              FRAME_CLASS,
              'touch-pan-y select-none',
              dragging ? 'cursor-grabbing' : count > 1 && 'cursor-grab',
            )}
          >
            <div
              aria-hidden="true"
              className="orbit-floor pointer-events-none absolute top-[90%] left-1/2 h-[20%] w-[calc(var(--orbit-card)*2)] -translate-x-1/2"
            />
            {movies.map((movie, index) => {
              const front = index === activeIndex;
              const near =
                Math.abs(signedOffset(index, activeIndex, count)) <=
                EAGER_RANGE;
              return (
                <Link
                  key={movie.id}
                  ref={(node) => {
                    cardRefs.current[index] = node;
                  }}
                  to={`/movies/${movie.id}`}
                  draggable={false}
                  tabIndex={front ? 0 : -1}
                  aria-hidden={front ? undefined : true}
                  onMouseDown={(event) => {
                    if (!front) event.preventDefault();
                  }}
                  onClick={(event) => {
                    if (front) return;
                    event.preventDefault();
                    goTo(index);
                  }}
                  className="group absolute top-1/2 left-1/2 block aspect-2/3 w-(--orbit-card) rounded-poster outline-offset-4 will-change-transform [backface-visibility:hidden]"
                >
                  {front && (
                    <span className="sr-only">
                      {movie.title}, xem chi tiết phim
                    </span>
                  )}
                  <Sunlit
                    className={cn(
                      'size-full rounded-poster transition-[translate,box-shadow] duration-200 motion-safe:group-hover:-translate-y-1',
                      front
                        ? 'shadow-[0_26px_44px_-14px_rgb(9_26_45/0.65)] ring-3 ring-gold group-hover:shadow-[0_32px_52px_-16px_rgb(21_87_129/0.6)]'
                        : 'shadow-[0_22px_36px_-14px_rgb(9_26_45/0.6)] ring-1 ring-white/40',
                    )}
                  >
                    <Poster
                      movie={movie}
                      loading={near ? 'eager' : 'lazy'}
                      className="size-full"
                    />
                  </Sunlit>
                </Link>
              );
            })}
          </div>
          {count > 1 && (
            <Button
              variant="ghost"
              size="icon"
              className={cn(ARROW_CLASS, 'right-3 xl:right-5')}
              onClick={() => step(1)}
              aria-label="Phim nổi bật tiếp theo"
            >
              <ChevronRight aria-hidden="true" className="size-5!" />
            </Button>
          )}
        </div>

        <div className="mt-5">
          <FeaturedPanel
            movie={active}
            next={count > 1 ? movies[(activeIndex + 1) % count] : undefined}
            live={!autoplay}
            onTrailer={() => {
              setTrailerMovie(active);
              setTrailerOpen(true);
            }}
            controls={
              count > 1 && (
                <div className="flex items-center gap-3">
                  <p
                    aria-hidden="true"
                    className="text-sm font-semibold text-white tabular-nums"
                  >
                    {activeIndex + 1} / {count}
                  </p>
                  {!reduced && (
                    <>
                      <span
                        aria-hidden="true"
                        className="block h-1 w-28 overflow-hidden rounded-full bg-white/30 lg:w-36"
                      >
                        <span
                          key={activeIndex}
                          className="orbit-progress block size-full rounded-full bg-gold"
                          style={{
                            animationDuration: `${AUTOPLAY_MS}ms`,
                            animationPlayState: autoplay ? 'running' : 'paused',
                          }}
                          onAnimationEnd={() => step(1)}
                        />
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="rounded-full border border-white/50 text-white hover:border-white hover:bg-white/15 hover:text-white"
                        onClick={() => setPaused((value) => !value)}
                        aria-pressed={paused}
                        aria-label="Tạm dừng tự chuyển"
                      >
                        {paused ? (
                          <Play aria-hidden="true" />
                        ) : (
                          <Pause aria-hidden="true" />
                        )}
                      </Button>
                    </>
                  )}
                </div>
              )
            }
          />
        </div>
      </section>

      <TrailerDialog
        movie={trailerMovie}
        open={trailerOpen}
        onClose={() => setTrailerOpen(false)}
      />
    </>
  );
}
