import { genreLabel } from '@skycinema/contracts';
import { CalendarDays, Clock3, Play, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Button } from '../../../components/ui/button';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';
import {
  formatDayMonth,
  formatDuration,
  formatTime,
} from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { mainGenre } from '../genres';
import { canBook, showtimeDay } from '../next-showtime';
import type { MovieDetail } from '../types';
import type { MovieLinkState } from './movie-card';
import { Poster } from './poster';
import { TrailerDialog } from './trailer-dialog';

const GRID_CLASSES =
  'grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 md:grid-cols-4 md:gap-y-9 lg:gap-x-6';

function TimeLine({ movie }: { movie: MovieDetail }) {
  const { nextShowtime } = movie;
  if (nextShowtime) {
    return (
      <>
        <Clock3 aria-hidden="true" className="size-4 shrink-0" />
        <span>
          <span className="sr-only">Suất gần nhất </span>
          {showtimeDay(nextShowtime.startsAt)}{' '}
          <strong className="font-semibold">
            {formatTime(nextShowtime.startsAt)}
          </strong>
        </span>
      </>
    );
  }
  if (movie.releaseState === 'coming-soon') {
    return (
      <>
        <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
        Khởi chiếu {formatDayMonth(movie.releaseDate)}
      </>
    );
  }
  return nextShowtime === null ? 'Chưa có lịch chiếu' : null;
}

type MovieListingCardProps = {
  movie: MovieDetail;
  selectedGenreIds?: readonly string[];
  bookingSearch?: string;
  linkState?: MovieLinkState;
  onTrailer: () => void;
};

export function MovieListingCard({
  movie,
  selectedGenreIds,
  bookingSearch = '',
  linkState,
  onTrailer,
}: MovieListingCardProps) {
  const detailPath = `/movies/${movie.id}`;
  const genre = mainGenre(movie.genres, selectedGenreIds);
  const bookLabel =
    movie.releaseState === 'coming-soon' ? 'Đặt vé trước' : 'Đặt vé';

  return (
    <article className="flex w-full flex-col">
      <div className="listing-media relative">
        <div className="listing-poster relative overflow-hidden rounded-panel">
          <Link
            to={detailPath}
            state={linkState}
            tabIndex={-1}
            aria-hidden="true"
            className="block"
          >
            <Poster movie={movie} className="rounded-panel" />
          </Link>
          {movie.trailerUrl && (
            <>
              <span className="listing-shade" />
              <button
                type="button"
                onClick={onTrailer}
                className="listing-trailer"
              >
                <Play aria-hidden="true" className="size-4 fill-current" />
                <span className="listing-trailer-label">
                  Xem trailer
                  <span className="sr-only"> phim {movie.title}</span>
                </span>
              </button>
            </>
          )}
        </div>
      </div>
      <h3 className="mt-3.5 text-[15px] leading-snug font-semibold text-foreground md:text-base xl:text-lg">
        <Link
          to={detailPath}
          state={linkState}
          title={movie.title}
          className="line-clamp-2 min-h-[2lh] rounded-sm hover:underline hover:underline-offset-4"
        >
          {movie.title}
        </Link>
      </h3>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground md:text-sm">
        <AgeRatingBadge rating={movie.ageRating} />
        <span className="whitespace-nowrap">
          {formatDuration(movie.durationMinutes)}
        </span>
        {genre && (
          <span className="whitespace-nowrap">{genreLabel(genre.name)}</span>
        )}
      </p>
      <p className="mt-auto flex min-h-7 items-center gap-1.5 pt-1.5 text-[13px] text-foreground md:text-sm">
        <TimeLine movie={movie} />
      </p>
      {canBook(movie) ? (
        <Button asChild className="mt-3 w-full">
          <Link
            to={`${detailPath}${bookingSearch}#showtimes`}
            state={linkState}
          >
            <Ticket aria-hidden="true" />
            {bookLabel}
            <span className="sr-only"> phim {movie.title}</span>
          </Link>
        </Button>
      ) : (
        <Button asChild variant="secondary" className="mt-3 w-full">
          <Link to={detailPath} state={linkState}>
            Xem chi tiết<span className="sr-only"> phim {movie.title}</span>
          </Link>
        </Button>
      )}
    </article>
  );
}

export function MovieListing({
  movies,
  className,
  ...cardProps
}: {
  movies: MovieDetail[];
  className?: string;
} & Pick<
  MovieListingCardProps,
  'selectedGenreIds' | 'bookingSearch' | 'linkState'
>) {
  const [trailer, setTrailer] = useState<MovieDetail | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);

  return (
    <>
      <ul className={cn(GRID_CLASSES, className)}>
        {movies.map((movie) => (
          <li key={movie.id} className="flex">
            <MovieListingCard
              {...cardProps}
              movie={movie}
              onTrailer={() => {
                setTrailer(movie);
                setTrailerOpen(true);
              }}
            />
          </li>
        ))}
      </ul>
      <TrailerDialog
        movie={trailer}
        open={trailerOpen}
        onClose={() => setTrailerOpen(false)}
      />
    </>
  );
}

export function MovieListingSkeleton({ count }: { count: number }) {
  return (
    <SkeletonGroup label="Đang tải danh sách phim" className={GRID_CLASSES}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex flex-col">
          <Skeleton className="aspect-[2/3] rounded-panel" />
          <Skeleton className="mt-3.5 h-11 w-3/4" />
          <Skeleton className="mt-1.5 h-6 w-1/2" />
          <Skeleton className="mt-1.5 h-5 w-2/3" />
          <Skeleton className="mt-3 h-11 w-full" />
        </div>
      ))}
    </SkeletonGroup>
  );
}
