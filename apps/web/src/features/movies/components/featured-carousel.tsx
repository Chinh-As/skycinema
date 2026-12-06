import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Skeleton } from '../../../components/ui/skeleton';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { cn } from '../../../lib/utils';
import { useFeaturedMovies } from '../hooks/use-movies';
import type { MovieListItem } from '../types';
import { PosterArt } from './poster';
import { TrailerDialog } from './trailer-dialog';

const AUTOPLAY_MS = 7000;
const SLIDE_MS = 350;
const SWIPE_MIN_PX = 40;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const canAnimate =
  typeof Element !== 'undefined' &&
  typeof Element.prototype.animate === 'function';

const BANNER_HEIGHT = 'h-[180px] md:h-[246px] xl:h-[336px]';

function subscribeVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

function usePageVisible() {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === 'visible',
    () => true,
  );
}

function SectionHeader({
  titleId,
  children,
}: {
  titleId: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2
        id={titleId}
        className="font-display text-[26px] leading-tight text-foreground md:text-[30px] xl:text-[33px]"
      >
        Phim nổi bật
      </h2>
      {children}
    </div>
  );
}

export function FeaturedCarousel({ className }: { className?: string }) {
  const titleId = useId();
  const query = useFeaturedMovies();

  if (query.isPending) {
    return (
      <section aria-labelledby={titleId} className={className}>
        <SectionHeader titleId={titleId} />
        <div role="status" className="mt-4 md:mt-5">
          <span className="sr-only">Đang tải phim nổi bật</span>
          <Skeleton className={cn(BANNER_HEIGHT, 'rounded-banner')} />
        </div>
      </section>
    );
  }

  if (query.isError) {
    return (
      <section aria-labelledby={titleId} className={className}>
        <SectionHeader titleId={titleId} />
        <div
          className={cn(
            BANNER_HEIGHT,
            'mt-4 flex flex-col items-center justify-center gap-3 rounded-banner border border-border bg-card px-6 text-center md:mt-5',
          )}
        >
          <p className="text-base text-foreground">
            Chưa tải được phim nổi bật.
          </p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        </div>
      </section>
    );
  }

  if (query.data.length === 0) return null;

  return (
    <CarouselView movies={query.data} titleId={titleId} className={className} />
  );
}

type CarouselViewProps = {
  movies: MovieListItem[];
  titleId: string;
  className?: string;
};

function CarouselView({ movies, titleId, className }: CarouselViewProps) {
  const reduced = useReducedMotion();
  const pageVisible = usePageVisible();
  const count = movies.length;

  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [playing, setPlaying] = useState(() => !reduced);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(true);
  const [trailerMovie, setTrailerMovie] = useState<MovieListItem | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const directionRef = useRef<1 | -1>(1);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const autoplay =
    playing &&
    !hovered &&
    !focused &&
    inView &&
    pageVisible &&
    !trailerOpen &&
    count > 1;

  function goTo(target: number, direction: 1 | -1) {
    const next = (target + count) % count;
    if (next === index) return;
    directionRef.current = direction;
    setLeaving(reduced || !canAnimate ? null : index);
    setIndex(next);
  }

  const showNext = () => goTo(index + 1, 1);
  const showPrevious = () => goTo(index - 1, -1);

  useEffect(() => {
    if (!autoplay) return;
    const timer = window.setTimeout(() => {
      directionRef.current = 1;
      setLeaving(reduced || !canAnimate ? null : index);
      setIndex((index + 1) % count);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, index, count, reduced]);

  useLayoutEffect(() => {
    if (leaving === null) return;
    const incoming = slideRefs.current[index];
    const outgoing = slideRefs.current[leaving];
    if (!incoming || !outgoing) return;
    const direction = directionRef.current;
    const timing = { duration: SLIDE_MS, easing: SLIDE_EASING };
    const outAnimation = outgoing.animate(
      [
        { transform: 'translateX(0)' },
        { transform: `translateX(${-direction * 100}%)` },
      ],
      timing,
    );
    const inAnimation = incoming.animate(
      [
        { transform: `translateX(${direction * 100}%)` },
        { transform: 'translateX(0)' },
      ],
      timing,
    );
    inAnimation.onfinish = () => setLeaving(null);
    return () => {
      outAnimation.cancel();
      inAnimation.cancel();
    };
  }, [index, leaving]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) =>
      setInView(entry.isIntersecting),
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      showNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showPrevious();
    }
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < SWIPE_MIN_PX || Math.abs(deltaX) < Math.abs(deltaY))
      return;
    if (deltaX < 0) showNext();
    else showPrevious();
  }

  function openTrailer(movie: MovieListItem) {
    setTrailerMovie(movie);
    setTrailerOpen(true);
  }

  return (
    <>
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
        <SectionHeader titleId={titleId}>
          <div className="flex items-center gap-1 md:gap-2">
            <p
              aria-hidden="true"
              className="mr-1 text-sm text-muted-foreground tabular-nums md:mr-2"
            >
              {index + 1} / {count}
            </p>
            <Button
              variant="ghost"
              size="icon"
              onClick={showPrevious}
              aria-label="Phim nổi bật trước"
            >
              <ChevronLeft aria-hidden="true" className="size-5!" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setPlaying((value) => !value)}
              aria-label={playing ? 'Tạm dừng tự chuyển' : 'Bật tự chuyển'}
            >
              {playing ? (
                <Pause aria-hidden="true" className="size-5!" />
              ) : (
                <Play aria-hidden="true" className="size-5!" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={showNext}
              aria-label="Phim nổi bật tiếp theo"
            >
              <ChevronRight aria-hidden="true" className="size-5!" />
            </Button>
          </div>
        </SectionHeader>

        <div
          aria-live={autoplay ? 'off' : 'polite'}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className={cn(
            BANNER_HEIGHT,
            'relative mt-4 touch-pan-y overflow-hidden rounded-banner bg-navy md:mt-5',
          )}
        >
          {movies.map((movie, slideIndex) => {
            const active = slideIndex === index;
            return (
              <div
                key={movie.id}
                ref={(node) => {
                  slideRefs.current[slideIndex] = node;
                }}
                role="group"
                aria-roledescription="slide"
                aria-label={`${slideIndex + 1} / ${count}: ${movie.title}`}
                aria-hidden={!active}
                inert={!active}
                className={cn(
                  'absolute inset-0',
                  !active && slideIndex !== leaving && 'invisible',
                )}
              >
                <FeaturedSlide
                  movie={movie}
                  onTrailer={() => openTrailer(movie)}
                />
              </div>
            );
          })}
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

function FeaturedSlide({
  movie,
  onTrailer,
}: {
  movie: MovieListItem;
  onTrailer: () => void;
}) {
  const nowShowing = movie.releaseState === 'now-showing';
  const detailPath = `/movies/${movie.id}`;

  return (
    <div className="relative isolate size-full">
      {movie.backdropUrl ? (
        <img
          src={movie.backdropUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 -z-10 size-full object-cover"
        />
      ) : (
        <PosterArt
          seed={movie.id}
          title={movie.title}
          variant="banner"
          className="absolute inset-0 -z-10"
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-linear-to-r from-black/60 via-black/25 to-transparent"
      />
      <div className="surface-dark flex size-full flex-col px-3 pt-8 pb-3 text-white md:px-6 md:pt-14 md:pb-8 xl:px-10 xl:pt-[84px] xl:pb-8">
        <p className="text-sm font-semibold md:text-[15px]">
          {nowShowing ? 'Đang chiếu' : 'Sắp chiếu'}
        </p>
        <h3 className="mt-1 line-clamp-1 font-display text-[32px] leading-[1.15] md:text-[44px] xl:text-[60px]">
          {movie.title}
        </h3>
        <div className="mt-auto flex flex-wrap gap-2 md:gap-3">
          {nowShowing && (
            <Button asChild className="ring-1 ring-white/20">
              <Link to={`${detailPath}#showtimes`}>
                Đặt vé<span className="sr-only"> phim {movie.title}</span>
              </Link>
            </Button>
          )}
          <Button asChild variant="light">
            <Link to={detailPath}>
              Chi tiết<span className="sr-only"> phim {movie.title}</span>
            </Link>
          </Button>
          <Button
            variant="outline"
            onClick={onTrailer}
            aria-label={`Xem trailer phim ${movie.title}`}
            className="border-white/60 px-3 text-white hover:bg-white/15 sm:px-4"
          >
            <Play aria-hidden="true" />
            <span className="hidden sm:inline">Xem trailer</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
