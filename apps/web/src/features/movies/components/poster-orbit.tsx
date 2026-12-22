import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { Sunlit } from '../../../components/sky/sunlit';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Button } from '../../../components/ui/button';
import { useDemoState } from '../../../hooks/use-demo-state';
import { usePageVisible } from '../../../hooks/use-page-visible';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { formatDuration } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { useMotionPaused } from '../../../theme/motion-preference';
import { useFeaturedMovies } from '../hooks/use-movies';
import {
  ORBIT_INTRO_MS,
  useOrbitRotation,
  type OrbitRender,
} from '../hooks/use-orbit-rotation';
import type { MovieListItem } from '../types';
import {
  NARROW_BELOW_PX,
  ORBIT_LAYOUTS,
  cardPose,
  easeOutCubic,
  introProgress,
  orbitDepth,
  orbitRadius,
  projectCard,
  signedOffset,
  stepDegrees,
  type OrbitLayoutName,
} from './orbit-math';
import { Poster } from './poster';
import { TrailerDialog } from './trailer-dialog';

const AUTOPLAY_MS = 5000;
const INTRO_SESSION_KEY = 'skycinema.orbit-intro';
const EAGER_RANGE = 3;
const FRONT_LIFT_PX = 10;

const FRAME_CLASS =
  'relative aspect-[1000/400] overflow-x-clip @max-[559px]:aspect-[520/380] [mask-image:linear-gradient(to_right,transparent,black_7%,black_93%,transparent)]';
const PANEL_CLASS =
  'rounded-panel border border-border bg-card p-4 text-foreground shadow-panel md:p-5';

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

function Heading({ id }: { id: string }) {
  return (
    <h2
      id={id}
      className="text-center font-display text-[26px] leading-tight text-foreground md:text-[30px] xl:text-[33px]"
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
      <Heading id={titleId} />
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
        <div role="status" className="@container mt-4 md:mt-5">
          <span className="sr-only">Đang tải phim nổi bật</span>
          <div className={cn(FRAME_CLASS, 'flex items-center justify-center')}>
            <div className="skeleton h-[62%] w-[22%] rounded-poster opacity-40" />
          </div>
          <div className={cn(PANEL_CLASS, 'mt-3 h-[124px] md:h-[112px]')} />
        </div>
      </Shell>
    );
  }

  if (query.isError) {
    return (
      <Shell titleId={titleId} className={className}>
        <div className="@container mt-4 md:mt-5">
          <div
            className={cn(
              FRAME_CLASS,
              'flex flex-col items-center justify-center gap-3 text-center [mask-image:none]',
            )}
          >
            <p className="text-base text-foreground">
              Chưa tải được phim nổi bật.
            </p>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          </div>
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
  movies: MovieListItem[];
  titleId: string;
};

function OrbitView({ movies, titleId, className }: OrbitViewProps) {
  const count = movies.length;
  const reduced = useReducedMotion();
  const pageVisible = usePageVisible();
  const motionPaused = useMotionPaused();

  const [paused, setPaused] = useState(false);
  const [layoutName, setLayoutName] = useState<OrbitLayoutName>('wide');
  const [playIntro] = useState(readIntroPending);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(true);
  const [trailerMovie, setTrailerMovie] = useState<MovieListItem | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const scaleRef = useRef(1);

  const layout = ORBIT_LAYOUTS[layoutName];

  const render = useCallback<OrbitRender>(
    (position, introElapsed) => {
      const step = stepDegrees(count);
      const radius = orbitRadius(layout, step);
      const depth = orbitDepth(layout, radius);
      cardRefs.current.forEach((node, index) => {
        if (!node) return;
        const offset = signedOffset(index, position, count);
        let { angle, opacity } = cardPose(offset, step, count);
        if (introElapsed !== null) {
          const progress = introProgress(introElapsed, offset, ORBIT_INTRO_MS);
          angle *= easeOutCubic(progress);
          opacity *= Math.min(progress * 1.6, 1);
        }
        if (!projectCard(layout, radius, depth, angle).onStage) opacity = 0;
        const distance = Math.min(Math.abs(offset), 3);
        const lift = (1 - Math.min(distance, 1)) * FRONT_LIFT_PX;
        node.style.transform = `translate(-50%, -50%) translateY(${(-lift).toFixed(2)}px) translateZ(${depth.toFixed(1)}px) rotateY(${angle.toFixed(2)}deg) translateZ(${(-radius).toFixed(1)}px)`;
        node.style.filter =
          distance < 0.01
            ? 'none'
            : `brightness(${(1 - distance * 0.07).toFixed(3)}) saturate(${(1 - distance * 0.12).toFixed(3)})`;
        node.style.opacity = opacity.toFixed(3);
        node.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
        node.style.zIndex = String(Math.round(Math.abs(angle) * 10));
      });
    },
    [count, layout],
  );

  const pxPerCard = useCallback(
    () => layout.cardWidth * layout.gap * layout.frontScale * scaleRef.current,
    [layout],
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

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const stage = stageRef.current;
    if (!frame || !stage) return;
    const apply = (width: number) => {
      const name: OrbitLayoutName = width < NARROW_BELOW_PX ? 'narrow' : 'wide';
      const scale = width / ORBIT_LAYOUTS[name].stageWidth;
      scaleRef.current = scale;
      stage.style.scale = scale.toFixed(4);
      setLayoutName(name);
    };
    apply(frame.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) apply(entry.contentRect.width);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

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
    !motionPaused &&
    !reduced &&
    !hovered &&
    !focused &&
    !dragging &&
    !trailerOpen &&
    inView &&
    pageVisible &&
    count > 1;

  useEffect(() => {
    if (!autoplay) return;
    const timer = window.setTimeout(() => step(1), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, activeIndex, step]);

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
  const nowShowing = active.releaseState === 'now-showing';
  const detailPath = `/movies/${active.id}`;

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
        <Heading id={titleId} />

        <div className="@container relative isolate mt-4 md:mt-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[6%] inset-y-0 -z-10 bg-[radial-gradient(ellipse_at_center,var(--sky-from)_0%,transparent_70%)]"
          />
          <div
            ref={frameRef}
            {...dragHandlers}
            onDragStart={(event) => event.preventDefault()}
            className={cn(
              FRAME_CLASS,
              'touch-pan-y select-none',
              dragging ? 'cursor-grabbing' : count > 1 && 'cursor-grab',
            )}
          >
            <div
              key={activeIndex}
              aria-hidden="true"
              className="orbit-halo pointer-events-none absolute top-1/2 left-1/2 aspect-square w-[34%] max-w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full motion-safe:animate-[orbit-halo-in_600ms_ease-out] @max-[559px]:w-[70%]"
            />
            <div
              ref={stageRef}
              className="absolute top-1/2 left-1/2 origin-center"
              style={{
                width: layout.stageWidth,
                height: layout.stageHeight,
                perspective: layout.perspective,
                translate: '-50% -50%',
              }}
            >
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
                    className="group absolute top-1/2 left-1/2 block rounded-poster outline-offset-4 will-change-transform [backface-visibility:hidden]"
                    style={{
                      width: layout.cardWidth,
                      height: layout.cardHeight,
                    }}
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
                          ? 'shadow-[0_26px_44px_-14px_rgb(9_26_45/0.65)] ring-2 ring-cream group-hover:shadow-[0_32px_52px_-16px_rgb(21_87_129/0.6)]'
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
          </div>
        </div>

        <div
          className={cn(
            PANEL_CLASS,
            'mx-auto mt-3 flex max-w-[880px] flex-col gap-4 md:flex-row md:items-end md:justify-between',
          )}
        >
          <div
            aria-live={autoplay ? 'off' : 'polite'}
            aria-atomic="true"
            className="min-w-0"
          >
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">
                {nowShowing ? 'Đang chiếu' : 'Sắp chiếu'}
              </span>
              <AgeRatingBadge rating={active.ageRating} />
              <span>{formatDuration(active.durationMinutes)}</span>
            </p>
            <p className="mt-1 line-clamp-1 font-display text-[28px] leading-tight text-foreground md:text-[32px]">
              {active.title}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 md:justify-end">
            <div className="flex flex-wrap gap-2">
              {nowShowing && (
                <Button asChild>
                  <Link to={`${detailPath}#showtimes`}>
                    Đặt vé<span className="sr-only"> phim {active.title}</span>
                  </Link>
                </Button>
              )}
              <Button asChild variant="secondary">
                <Link to={detailPath}>
                  Chi tiết
                  <span className="sr-only"> phim {active.title}</span>
                </Link>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setTrailerMovie(active);
                  setTrailerOpen(true);
                }}
                aria-label={`Xem trailer phim ${active.title}`}
                className="px-3 sm:px-4"
              >
                <Play aria-hidden="true" />
                <span className="hidden sm:inline">Trailer</span>
              </Button>
            </div>

            {count > 1 && (
              <div className="flex items-center">
                <p
                  aria-hidden="true"
                  className="mr-1 text-sm text-muted-foreground tabular-nums"
                >
                  {activeIndex + 1} / {count}
                </p>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => step(-1)}
                  aria-label="Phim nổi bật trước"
                >
                  <ChevronLeft aria-hidden="true" className="size-5!" />
                </Button>
                {!reduced && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setPaused((value) => !value)}
                    aria-pressed={paused}
                    aria-label="Tạm dừng tự chuyển"
                  >
                    {paused ? (
                      <Play aria-hidden="true" className="size-5!" />
                    ) : (
                      <Pause aria-hidden="true" className="size-5!" />
                    )}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => step(1)}
                  aria-label="Phim nổi bật tiếp theo"
                >
                  <ChevronRight aria-hidden="true" className="size-5!" />
                </Button>
              </div>
            )}
          </div>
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
