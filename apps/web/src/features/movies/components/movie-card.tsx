import { Link } from 'react-router-dom';
import { Sunlit } from '../../../components/sky/sunlit';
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
    <article
      className={cn(
        'group flex flex-col transition-transform duration-200 ease-out motion-safe:hover:-translate-y-1',
        className,
      )}
    >
      <Link
        to={detailPath}
        state={linkState}
        tabIndex={-1}
        aria-hidden="true"
        className="block rounded-poster shadow-[0_14px_28px_-16px_rgb(16_47_80/0.6)] ring-1 ring-white/50 transition-shadow duration-300 group-hover:shadow-[0_24px_44px_-18px_rgb(21_87_129/0.55)]"
      >
        <Sunlit className="rounded-poster">
          <Poster
            movie={movie}
            imageClassName="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.03]"
          />
        </Sunlit>
      </Link>
      <Heading className="mt-3 text-sm leading-snug font-semibold md:text-base xl:text-xl">
        <Link
          to={detailPath}
          state={linkState}
          className="line-clamp-2 rounded-sm hover:underline hover:underline-offset-4"
        >
          {movie.title}
        </Link>
      </Heading>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground md:text-sm">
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
