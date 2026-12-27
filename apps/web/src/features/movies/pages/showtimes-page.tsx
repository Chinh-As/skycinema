import { MapPin } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { SkyBand } from '../../../components/sky/sky-band';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';
import { Tabs, tabPanelProps } from '../../../components/ui/tabs';
import { useDemoState } from '../../../hooks/use-demo-state';
import { formatDateKeyLabel, formatDuration } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { DateStrip } from '../components/date-strip';
import { Poster } from '../components/poster';
import { EndTimeNote, ShowtimeList } from '../components/showtime-button';
import { ShowtimeFilterBar } from '../components/showtime-filter-bar';
import { groupByCinema, ShowtimeGroups } from '../components/showtime-group';
import {
  useCinemas,
  useShowtimeDates,
  useShowtimeMovies,
  useShowtimes,
} from '../hooks/use-showtimes';
import {
  applyShowtimeChanges,
  parseShowtimeFilters,
  resolveDate,
  type ShowtimeFilters,
  type ShowtimeView,
} from '../showtime-filters';
import type { ShowtimeWithMovie } from '../types';

const VIEW_TAB_ID = 'showtimes-view';

const VIEWS = [
  { value: 'movie', label: 'Theo phim' },
  { value: 'cinema', label: 'Theo rạp' },
] as const satisfies readonly { value: ShowtimeView; label: string }[];

type MovieShowtimes = {
  movie: ShowtimeWithMovie['movie'];
  showtimes: ShowtimeWithMovie[];
};

function groupByMovie(showtimes: ShowtimeWithMovie[]): MovieShowtimes[] {
  const groups = new Map<string, MovieShowtimes>();
  for (const showtime of showtimes) {
    const group = groups.get(showtime.movieId);
    if (group) group.showtimes.push(showtime);
    else
      groups.set(showtime.movieId, {
        movie: showtime.movie,
        showtimes: [showtime],
      });
  }
  return [...groups.values()];
}

function MovieSummary({
  movie,
  size,
  headingLevel,
}: {
  movie: ShowtimeWithMovie['movie'];
  size: 'lg' | 'sm';
  headingLevel: 2 | 3;
}) {
  const Heading = `h${headingLevel}` as const;
  const path = `/movies/${movie.id}`;
  return (
    <div className="flex items-center gap-4">
      <Link
        to={path}
        tabIndex={-1}
        aria-hidden="true"
        className={cn('shrink-0', size === 'lg' ? 'w-16' : 'w-12')}
      >
        <Poster movie={movie} className="rounded-[4px] [&_span]:hidden" />
      </Link>
      <div className="grid gap-1.5">
        <Heading
          className={cn(
            'leading-tight text-foreground',
            size === 'lg'
              ? 'font-display text-[26px] md:text-[30px]'
              : 'text-lg font-semibold',
          )}
        >
          <Link
            to={path}
            className="rounded-sm hover:underline hover:underline-offset-4"
          >
            {movie.title}
          </Link>
        </Heading>
        <p className="flex items-center gap-2.5 text-[15px] text-foreground">
          <AgeRatingBadge rating={movie.ageRating} />
          {formatDuration(movie.durationMinutes)}
        </p>
      </div>
    </div>
  );
}

function ByMovie({
  showtimes,
  cinemas,
}: {
  showtimes: ShowtimeWithMovie[];
  cinemas: NonNullable<ReturnType<typeof useCinemas>['data']>;
}) {
  return (
    <div className="divide-y divide-border">
      {groupByMovie(showtimes).map(({ movie, showtimes: items }) => (
        <article key={movie.id} className="py-8 first:pt-6">
          <MovieSummary movie={movie} size="lg" headingLevel={2} />
          <ShowtimeGroups
            groups={groupByCinema(items, cinemas)}
            className="mt-6"
          />
        </article>
      ))}
    </div>
  );
}

function ByCinema({
  showtimes,
  cinemas,
}: {
  showtimes: ShowtimeWithMovie[];
  cinemas: NonNullable<ReturnType<typeof useCinemas>['data']>;
}) {
  return (
    <div className="divide-y divide-border">
      {groupByCinema(showtimes, cinemas).map(({ cinema, showtimes: items }) => (
        <article key={cinema.id} className="py-8 first:pt-6">
          <h2 className="flex items-center gap-2.5 font-display text-[26px] leading-tight text-foreground md:text-[30px]">
            <MapPin aria-hidden="true" className="size-6 shrink-0" />
            {cinema.name}
          </h2>
          <ul className="mt-3 divide-y divide-border">
            {groupByMovie(items).map(({ movie, showtimes: movieItems }) => (
              <li
                key={movie.id}
                className="grid gap-4 py-5 md:grid-cols-[17rem_minmax(0,1fr)] md:gap-8"
              >
                <MovieSummary movie={movie} size="sm" headingLevel={3} />
                <ShowtimeList showtimes={movieItems} />
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

function ListSkeleton() {
  return (
    <SkeletonGroup label="Đang tải lịch chiếu" className="grid gap-10 pt-6">
      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="grid gap-5">
          <div className="flex items-center gap-4">
            <Skeleton className="h-24 w-16 rounded-[4px]" />
            <div className="grid gap-2">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-5 w-28" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex">
            {Array.from({ length: 3 }, (_, slot) => (
              <Skeleton key={slot} className="h-20 sm:w-34" />
            ))}
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

export default function ShowtimesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(
    () => parseShowtimeFilters(searchParams),
    [searchParams],
  );
  const demo = useDemoState();
  const dates = useShowtimeDates();
  const cinemas = useCinemas();
  const movies = useShowtimeMovies();
  const movie = movies.data?.find(({ id }) => id === filters.movieId);
  const date = resolveDate(
    filters.date ?? movie?.dates[0] ?? null,
    dates.data ?? [],
  );
  const waitingForMovie = filters.movieId !== null && movies.isPending;
  const showtimes = useShowtimes(
    {
      movieId: movie?.id,
      date,
      cinemaId: filters.cinemaId,
      format: filters.format,
      timeSlot: filters.timeSlot,
    },
    { enabled: date !== null && !waitingForMovie, demoState: demo.state },
  );

  const canClear = Boolean(
    movie || filters.cinemaId || filters.format || filters.timeSlot,
  );

  function update(changes: Partial<ShowtimeFilters>) {
    setSearchParams((current) => applyShowtimeChanges(current, changes), {
      preventScrollReset: true,
    });
  }

  function clearFilters() {
    update({
      movieId: null,
      cinemaId: null,
      format: null,
      timeSlot: null,
    });
  }

  function renderList() {
    if (showtimes.isError || dates.isError || cinemas.isError) {
      return (
        <EmptyState
          variant="error"
          title="Chưa tải được lịch chiếu"
          description="Kết nối đang gián đoạn. Bạn thử lại sau ít phút nhé."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void showtimes.refetch();
                void dates.refetch();
                void movies.refetch();
                void cinemas.refetch();
              }}
            >
              Thử lại
            </Button>
          }
        />
      );
    }

    if (dates.data?.length === 0)
      return <EmptyState title="Chưa có suất chiếu mở bán" />;
    if (!showtimes.data || !cinemas.data) return <ListSkeleton />;

    if (showtimes.data.length === 0) {
      const nextDate = movie?.dates.find((day) => day !== date);
      if (movie && nextDate && !movie.dates.includes(date ?? '')) {
        return (
          <EmptyState
            title={`${movie.title} không chiếu vào ${date ? formatDateKeyLabel(date) : 'ngày này'}`}
            description="Các ngày có suất của phim được tô đậm trên dải ngày."
            action={
              <Button
                variant="secondary"
                onClick={() => update({ date: nextDate })}
              >
                Xem {formatDateKeyLabel(nextDate)}
              </Button>
            }
          />
        );
      }
      return canClear ? (
        <EmptyState
          title="Không có suất chiếu phù hợp"
          description="Thử chọn ngày khác hoặc bỏ bớt bộ lọc."
          action={
            <Button variant="secondary" onClick={clearFilters}>
              Xóa bộ lọc
            </Button>
          }
        />
      ) : (
        <EmptyState
          title={`Chưa có suất chiếu vào ${date ? formatDateKeyLabel(date) : 'ngày này'}`}
          description="Bạn chọn ngày khác trên dải ngày phía trên nhé."
        />
      );
    }

    const View = filters.view === 'cinema' ? ByCinema : ByMovie;
    return (
      <div
        className={cn(
          'transition-opacity duration-150',
          showtimes.isPlaceholderData && 'opacity-60',
        )}
      >
        <EndTimeNote className="pt-5" />
        <View showtimes={showtimes.data} cinemas={cinemas.data} />
      </div>
    );
  }

  return (
    <>
      <title>Lịch chiếu · SkyCinema</title>
      <SkyBand title="Lịch chiếu" />
      <div className="page-container pt-6 pb-14 md:pt-8 md:pb-16">
        <ShowtimeFilterBar
          value={{ ...filters, movieId: movie?.id }}
          movies={movies.data ?? []}
          onChange={update}
          showTimeSlot
          onClear={clearFilters}
          canClear={canClear}
        />

        <div className="mt-6 grid gap-5">
          {dates.data ? (
            <DateStrip
              dates={dates.data}
              value={date}
              onChange={(day) => update({ date: day })}
              isEmpty={movie && ((day) => !movie.dates.includes(day))}
            />
          ) : (
            <Skeleton className="h-14 w-full max-w-xl" />
          )}
          <Tabs
            items={VIEWS}
            value={filters.view}
            onValueChange={(view) => update({ view })}
            label="Cách xem lịch chiếu"
            idBase={VIEW_TAB_ID}
            variant="segmented"
            className="w-fit"
          />
        </div>

        <p role="status" className="sr-only">
          {showtimes.data && !showtimes.isPlaceholderData
            ? `${showtimes.data.length} suất chiếu`
            : ''}
        </p>

        <div className="mt-6 border-t border-border">
          {VIEWS.map((view) => {
            const selected = view.value === filters.view;
            return (
              <div
                key={view.value}
                {...tabPanelProps(VIEW_TAB_ID, view.value)}
                hidden={!selected}
                aria-busy={selected && showtimes.isFetching}
                className="focus-visible:outline-offset-4"
              >
                {selected && renderList()}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
