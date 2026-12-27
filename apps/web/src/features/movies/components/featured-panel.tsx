import { CalendarDays, Play, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Button } from '../../../components/ui/button';
import {
  formatDate,
  formatDayMonth,
  formatDuration,
  formatTime,
  formatWeekday,
} from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { useNextShowtime } from '../hooks/use-showtimes';
import { canBook } from '../next-showtime';
import type { MovieDetail } from '../types';
import { FeaturedBackdrop } from './featured-backdrop';

export const FEATURED_PANEL_CLASS =
  'mx-auto max-w-[1152px] rounded-[28px] min-h-[600px] md:min-h-[364px]';

const LONG_TITLE = 16;
const GENRES_SHOWN = 2;

function genreLabel(movie: MovieDetail) {
  return movie.genres
    .slice(0, GENRES_SHOWN)
    .map((genre) => genre.name.replace(/^Phim\s+/i, ''))
    .join(', ');
}

const ON_DARK =
  'border-white/50 bg-navy/35 px-4 text-white hover:border-white hover:bg-navy/60';

function NextShowtime({ movie }: { movie: MovieDetail }) {
  const nowShowing = movie.releaseState === 'now-showing';
  const query = useNextShowtime(movie.id, {
    enabled: nowShowing && movie.nextShowtime === undefined,
  });
  const next = movie.nextShowtime ?? query.data;

  if (!nowShowing && !next) {
    return (
      <>
        <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
        <span>Khởi chiếu {formatDate(movie.releaseDate)}</span>
      </>
    );
  }

  return (
    <>
      <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
      {next ? (
        <Link
          to={`/showtimes/${next.id}/seats`}
          className="rounded-sm underline decoration-white/50 underline-offset-4 hover:decoration-white"
        >
          Suất gần nhất {formatTime(next.startsAt)},{' '}
          {formatWeekday(next.startsAt)} {formatDayMonth(next.startsAt)} tại{' '}
          {next.cinemaName}
        </Link>
      ) : (
        <span>
          {movie.nextShowtime === undefined && query.isPending
            ? 'Đang tìm suất gần nhất…'
            : query.isError
              ? 'Chưa tải được suất gần nhất'
              : 'Chưa có suất đang mở bán'}
        </span>
      )}
    </>
  );
}

type FeaturedPanelProps = {
  movie: MovieDetail;
  next?: MovieDetail;
  live: boolean;
  onTrailer: () => void;
  controls: ReactNode;
};

export function FeaturedPanel({
  movie,
  next,
  live,
  onTrailer,
  controls,
}: FeaturedPanelProps) {
  const nowShowing = movie.releaseState === 'now-showing';
  const detailPath = `/movies/${movie.id}`;

  return (
    <div
      data-may-avoid
      className={cn(
        FEATURED_PANEL_CLASS,
        'surface-dark relative isolate flex flex-col overflow-hidden border border-white/25 bg-featured text-white shadow-float',
      )}
    >
      <FeaturedBackdrop movie={movie} next={next} />

      <div className="flex flex-1 flex-col justify-between gap-5 p-5 pt-1 md:w-[62%] md:px-9 md:py-8 lg:w-[53%] xl:w-[48%]">
        <div aria-live={live ? 'polite' : 'off'} aria-atomic="true">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-gold"
              />
              {nowShowing ? 'Đang chiếu' : 'Sắp chiếu'}
            </span>
            <AgeRatingBadge rating={movie.ageRating} />
            <span>{formatDuration(movie.durationMinutes)}</span>
            <span className="line-clamp-1">{genreLabel(movie)}</span>
          </p>
          <p
            className={cn(
              'mt-2 line-clamp-3 font-display md:line-clamp-2 leading-[1.15] text-cream',
              movie.title.length > LONG_TITLE
                ? 'text-[24px] md:text-[28px] lg:text-[32px]'
                : 'text-[32px] md:text-[38px] lg:text-[46px]',
            )}
          >
            {movie.title}
          </p>
          <p className="mt-2 line-clamp-2 min-h-12 max-w-[52ch] text-[15px] leading-6">
            {movie.description}
          </p>
          <p className="mt-2 flex min-h-10 items-center gap-2 text-sm leading-5 font-semibold">
            <NextShowtime movie={movie} />
          </p>
        </div>

        <div className="flex flex-wrap gap-2 md:gap-3">
          {canBook(movie) && (
            <Button
              asChild
              variant="light"
              className="bg-gold px-5 [--sweep-color:rgb(255_255_255/0.7)] hover:bg-gold-hover"
            >
              <Link to={`${detailPath}#showtimes`}>
                <Ticket aria-hidden="true" />
                Đặt vé<span className="sr-only"> phim {movie.title}</span>
              </Link>
            </Button>
          )}
          <Button asChild variant="outline" className={ON_DARK}>
            <Link to={detailPath}>
              Chi tiết
              <span className="sr-only"> phim {movie.title}</span>
            </Link>
          </Button>
          {movie.trailerUrl && (
            <Button
              variant="outline"
              onClick={onTrailer}
              aria-label={`Xem trailer phim ${movie.title}`}
              className={ON_DARK}
            >
              <Play aria-hidden="true" />
              Trailer
            </Button>
          )}
        </div>
      </div>

      {controls && (
        <div className="px-5 pb-5 md:absolute md:right-6 md:bottom-6 md:rounded-full md:bg-navy/65 md:p-1.5 md:pl-4">
          {controls}
        </div>
      )}
    </div>
  );
}
