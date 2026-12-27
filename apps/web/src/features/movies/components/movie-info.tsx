import { AGE_RATING_NOTES, genreLabel } from '@skycinema/contracts';
import { CalendarDays, ChevronDown, Clock3, Play, Ticket } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link } from 'react-router';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Button } from '../../../components/ui/button';
import { formatDate, formatDuration } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { applyFilterChanges } from '../movie-filters';
import { canBook } from '../next-showtime';
import type { MovieDetail } from '../types';
import { BackdropLayer } from './featured-backdrop';
import { Poster } from './poster';
import { ShareButton } from './share-button';

const SHORT_CAST = 3;
const LONG_TITLE = 26;

function genrePath(movie: MovieDetail, genreId: string) {
  const search = applyFilterChanges(new URLSearchParams(), {
    genreIds: [genreId],
    releaseState: movie.releaseState,
  });
  return `/movies?${search}`;
}

function useIsClamped(ref: RefObject<HTMLElement | null>, expanded: boolean) {
  const [clamped, setClamped] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || expanded || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setClamped(node.scrollHeight > node.clientHeight + 1),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, expanded]);

  return clamped;
}

function MovieBackdrop({ movie }: { movie: MovieDetail }) {
  return (
    <div
      aria-hidden="true"
      className="detail-backdrop pointer-events-none relative -z-10 -mx-4 aspect-video sm:aspect-[24/10] md:-mx-8 lg:absolute lg:top-0 lg:right-0 lg:mx-0 lg:aspect-auto lg:h-[min(42rem,100%)] lg:w-[64%]"
    >
      <BackdropLayer
        key={movie.id}
        movie={movie}
        loading="eager"
        sizes="(min-width: 1024px) 64vw, 100vw"
      />
    </div>
  );
}

function CrewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-semibold text-foreground">{label}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}

function MovieStory({ movie }: { movie: MovieDetail }) {
  const id = useId();
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const clamped = useIsClamped(descriptionRef, expanded);
  const cast = movie.cast?.split(', ') ?? [];
  const canExpand = expanded || clamped || cast.length > SHORT_CAST;

  return (
    <div id={id} className="grid justify-items-start gap-3">
      <p
        ref={descriptionRef}
        className={cn(
          'text-[15px] leading-7 text-foreground md:text-base',
          !expanded && 'line-clamp-4',
        )}
      >
        {movie.description}
      </p>
      {(movie.director || cast.length > 0) && (
        <dl className="grid gap-1 text-[15px] leading-6">
          {movie.director && (
            <CrewRow label="Đạo diễn">{movie.director}</CrewRow>
          )}
          {cast.length > 0 && (
            <CrewRow label="Diễn viên">
              {expanded
                ? cast.join(', ')
                : `${cast.slice(0, SHORT_CAST).join(', ')}${cast.length > SHORT_CAST ? '…' : ''}`}
            </CrewRow>
          )}
        </dl>
      )}
      {canExpand && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((current) => !current)}
          className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-control text-[15px] font-semibold text-accent-foreground underline-offset-4 hover:underline"
        >
          {expanded ? 'Thu gọn' : 'Xem thêm'}
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4', expanded && 'rotate-180')}
          />
        </button>
      )}
    </div>
  );
}

export function MovieInfo({
  movie,
  onBook,
  onTrailer,
}: {
  movie: MovieDetail;
  onBook: () => void;
  onTrailer: () => void;
}) {
  const nowShowing = movie.releaseState === 'now-showing';
  const bookable = canBook(movie);
  const longTitle = movie.title.length > LONG_TITLE;

  return (
    <>
      <MovieBackdrop movie={movie} />
      <section
        aria-label="Thông tin phim"
        className="relative grid wrap-anywhere grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-6 lg:mt-1 lg:grid-cols-[17rem_minmax(0,26rem)] lg:gap-x-9 xl:grid-cols-[18rem_minmax(0,32rem)]"
      >
        <span
          aria-hidden="true"
          className="detail-veil pointer-events-none absolute -inset-y-16 -right-24 left-[15%] -z-10 hidden lg:block"
        />
        <Poster
          movie={movie}
          loading="eager"
          alt={`Poster phim ${movie.title}`}
          className="-mt-16 self-start rounded-[12px]! sm:-mt-32 lg:mt-0 shadow-[0_22px_40px_-22px_var(--float-shadow)] ring-1 ring-white/40 lg:row-span-2 lg:rounded-[16px]!"
        />

        <div
          data-may-avoid
          className="grid content-start justify-items-start gap-2 self-start pt-1 lg:gap-2.5 lg:pt-0"
        >
          <p className="flex items-center gap-2 text-sm font-semibold text-accent-foreground">
            <span
              aria-hidden="true"
              className={cn(
                'size-2 rounded-full',
                nowShowing ? 'bg-success' : 'bg-gold ring-1 ring-foreground/40',
              )}
            />
            {nowShowing ? 'Đang chiếu' : 'Sắp chiếu'}
          </p>
          <div className="grid gap-1">
            <h1
              className={cn(
                'font-display text-balance text-foreground',
                longTitle
                  ? 'text-[23px] sm:text-[32px] xl:text-[38px]'
                  : 'text-[27px] sm:text-[40px] xl:text-[48px]',
                'leading-[1.12]',
              )}
            >
              {movie.title}
            </h1>
            {movie.originalTitle && movie.originalTitle !== movie.title && (
              <p className="text-[15px] text-muted-foreground">
                <span className="sr-only">Tên gốc: </span>
                {movie.originalTitle}
              </p>
            )}
          </div>
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[15px] text-foreground">
            <li className="flex items-center gap-2">
              <AgeRatingBadge rating={movie.ageRating} />
              <span aria-hidden="true" className="text-sm">
                {AGE_RATING_NOTES[movie.ageRating]}
              </span>
            </li>
            <li className="flex items-center gap-1.5">
              <Clock3 aria-hidden="true" className="size-4" />
              {formatDuration(movie.durationMinutes)}
            </li>
            <li className="flex items-center gap-1.5">
              <CalendarDays aria-hidden="true" className="size-4" />
              <span className="sr-only">Khởi chiếu </span>
              {formatDate(`${movie.releaseDate}T12:00:00+07:00`)}
            </li>
          </ul>
        </div>

        <div className="col-span-2 grid content-start gap-4 lg:col-span-1 lg:col-start-2 lg:gap-3.5">
          {movie.genres.length > 0 && (
            <ul aria-label="Thể loại" className="flex flex-wrap gap-2">
              {movie.genres.map((genre) => (
                <li key={genre.id}>
                  <Link
                    to={genrePath(movie, genre.id)}
                    className="inline-flex min-h-9 items-center rounded-full border border-glass-rule bg-glass-chip px-3.5 text-sm text-foreground transition-colors hover:border-field hover:bg-accent"
                  >
                    <span className="sr-only">Xem phim cùng thể loại </span>
                    {genreLabel(genre.name)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <MovieStory key={movie.id} movie={movie} />
          <div className="flex flex-wrap gap-2.5 sm:gap-3">
            {bookable && (
              <Button size="lg" onClick={onBook} className="max-sm:w-full">
                <Ticket aria-hidden="true" />
                {nowShowing ? 'Đặt vé' : 'Đặt vé trước'}
              </Button>
            )}
            {movie.trailerUrl && (
              <Button
                size="lg"
                variant={bookable ? 'secondary' : 'default'}
                onClick={onTrailer}
                className="max-sm:flex-1 max-sm:px-3"
              >
                <Play aria-hidden="true" />
                Xem trailer
              </Button>
            )}
            <ShareButton movie={movie} className="max-sm:flex-1 max-sm:px-3" />
          </div>
        </div>
      </section>
    </>
  );
}
