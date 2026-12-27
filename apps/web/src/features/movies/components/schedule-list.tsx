import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';
import { formatDuration } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { groupByCinema, groupByMovie } from '../showtime-groups';
import type { Cinema, ShowtimeWithMovie } from '../types';
import { Poster } from './poster';
import { ShowtimeList } from './showtime-button';
import { CinemaName, CinemaRow } from './showtime-group';

type ScheduleProps = { showtimes: ShowtimeWithMovie[]; cinemas: Cinema[] };

const BY_MOVIE_GRID =
  'grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-4 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:grid-rows-[auto_1fr] sm:gap-x-5 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-x-6';

function PosterLink({ movie }: { movie: ShowtimeWithMovie['movie'] }) {
  return (
    <Link
      to={`/movies/${movie.id}`}
      tabIndex={-1}
      aria-hidden="true"
      className="self-start sm:row-span-2"
    >
      <Poster
        movie={movie}
        className="rounded-[10px]! shadow-[0_14px_26px_-16px_var(--float-shadow)]"
      />
    </Link>
  );
}

function MovieSummary({
  movie,
  headingLevel,
}: {
  movie: ShowtimeWithMovie['movie'];
  headingLevel: 2 | 3;
}) {
  const Heading = `h${headingLevel}` as const;
  const path = `/movies/${movie.id}`;
  return (
    <div className="grid content-start justify-items-start gap-1.5">
      <Heading
        className={cn(
          headingLevel === 2
            ? 'font-display text-[21px] sm:text-[26px] lg:text-[28px]'
            : 'text-base font-semibold sm:text-lg',
          'leading-tight text-foreground sm:leading-tight',
        )}
      >
        <Link
          to={path}
          className="rounded-sm wrap-anywhere hover:underline hover:underline-offset-4"
        >
          {movie.title}
        </Link>
      </Heading>
      <p className="flex items-center gap-2.5 text-[15px] text-foreground">
        <AgeRatingBadge rating={movie.ageRating} />
        {formatDuration(movie.durationMinutes)}
      </p>
      <Link
        to={path}
        className="-my-1 inline-flex min-h-11 items-center gap-0.5 rounded-control text-sm font-semibold text-accent-foreground underline-offset-4 hover:underline"
      >
        Xem chi tiết
        <span className="sr-only"> phim {movie.title}</span>
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </div>
  );
}

export function ScheduleByMovie({ showtimes, cinemas }: ScheduleProps) {
  return (
    <div className="grid gap-5">
      {groupByMovie(showtimes).map(({ movie, showtimes: items }) => (
        <article
          key={movie.id}
          className={cn('glass-panel p-4 md:p-5', BY_MOVIE_GRID)}
        >
          <PosterLink movie={movie} />
          <MovieSummary movie={movie} headingLevel={2} />
          <div className="col-span-2 divide-y divide-glass-rule sm:col-span-1 sm:col-start-2">
            {groupByCinema(items, cinemas).map((group) => (
              <CinemaRow
                key={group.cinema.id}
                group={group}
                className="py-4 first:pt-0 last:pb-0"
              />
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

export function ScheduleByCinema({ showtimes, cinemas }: ScheduleProps) {
  return (
    <div className="grid gap-5">
      {groupByCinema(showtimes, cinemas).map(({ cinema, showtimes: items }) => (
        <article key={cinema.id} className="glass-panel p-4 md:p-5">
          <CinemaName
            name={cinema.name}
            headingLevel={2}
            className="font-display text-[21px] sm:text-[26px] leading-tight [&_svg]:mt-1"
          />
          <ul className="mt-5 grid gap-x-8 gap-y-7 lg:grid-cols-2">
            {groupByMovie(items).map(({ movie, showtimes: movieItems }) => (
              <li
                key={movie.id}
                className="grid grid-cols-[5rem_minmax(0,1fr)] content-start gap-x-4 gap-y-3 sm:grid-cols-[6rem_minmax(0,1fr)] sm:grid-rows-[auto_1fr] lg:grid-cols-[7rem_minmax(0,1fr)]"
              >
                <PosterLink movie={movie} />
                <MovieSummary movie={movie} headingLevel={3} />
                <ShowtimeList
                  showtimes={movieItems}
                  className="col-span-2 content-start sm:col-span-1 sm:col-start-2 lg:grid-cols-2"
                />
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

export function ScheduleSkeleton() {
  return (
    <SkeletonGroup label="Đang tải lịch chiếu" className="grid gap-5">
      {Array.from({ length: 2 }, (_, index) => (
        <div
          key={index}
          className={cn('glass-panel p-4 md:p-5', BY_MOVIE_GRID)}
        >
          <Skeleton className="aspect-[2/3] rounded-[10px] sm:row-span-2" />
          <div className="grid content-start gap-2.5">
            <Skeleton className="h-7 w-48 max-w-full" />
            <Skeleton className="h-6 w-28" />
          </div>
          <div className="col-span-2 grid grid-cols-2 content-start gap-3 sm:col-span-1 sm:col-start-2 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, slot) => (
              <Skeleton key={slot} className="h-28" />
            ))}
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}
