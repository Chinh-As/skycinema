import { Link } from 'react-router-dom';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Button } from '../../../components/ui/button';
import { Skeleton } from '../../../components/ui/skeleton';
import { formatDayMonth, formatDuration } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import type { MovieListItem } from '../types';
import { Poster } from './poster';

export type MovieLinkState = { moviesSearch: string };

type MovieCardProps = {
  movie: MovieListItem;
  headingLevel?: 2 | 3;
  linkState?: MovieLinkState;
  className?: string;
};

export function MovieCard({
  movie,
  headingLevel = 3,
  linkState,
  className,
}: MovieCardProps) {
  const Heading = `h${headingLevel}` as const;
  const detailPath = `/movies/${movie.id}`;
  const nowShowing = movie.releaseState === 'now-showing';

  return (
    <article className={cn('movie-card flex flex-col', className)}>
      <Link
        to={detailPath}
        state={linkState}
        tabIndex={-1}
        aria-hidden="true"
        className="movie-card-clouds relative block rounded-poster"
      >
        <span className="movie-card-cloud-bank" />
        <Poster
          movie={movie}
          className="movie-card-poster shadow-[0_14px_28px_-16px_rgb(16_47_80/0.6)] ring-1 ring-white/50"
        />
      </Link>
      <Heading className="mt-3 text-sm leading-snug font-semibold md:text-base xl:text-xl">
        <Link
          to={detailPath}
          state={linkState}
          className="line-clamp-2 min-h-6 rounded-sm hover:underline hover:underline-offset-4"
        >
          {movie.title}
        </Link>
      </Heading>
      <p className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1.5 text-xs text-muted-foreground md:text-sm">
        <AgeRatingBadge rating={movie.ageRating} />
        <span>{formatDuration(movie.durationMinutes)}</span>
        {!nowShowing && (
          <span>· Khởi chiếu {formatDayMonth(movie.releaseDate)}</span>
        )}
      </p>
      <div className="mt-3">
        {nowShowing ? (
          <Button asChild className="w-full sm:w-auto sm:px-7">
            <Link to={`${detailPath}#showtimes`} state={linkState}>
              Đặt vé<span className="sr-only"> phim {movie.title}</span>
            </Link>
          </Button>
        ) : (
          <Button asChild variant="secondary" className="w-full sm:w-auto">
            <Link to={detailPath} state={linkState}>
              Chi tiết<span className="sr-only"> phim {movie.title}</span>
            </Link>
          </Button>
        )}
      </div>
    </article>
  );
}

export function MovieCardSkeleton() {
  return (
    <div className="flex flex-col">
      <Skeleton className="aspect-[2/3] rounded-poster" />
      <Skeleton className="mt-3 h-5 w-3/4" />
      <Skeleton className="mt-2 h-4 w-1/2" />
      <Skeleton className="mt-3 h-11 w-full sm:w-28" />
    </div>
  );
}
