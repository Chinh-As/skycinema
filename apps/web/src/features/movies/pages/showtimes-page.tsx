import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Skeleton } from '../../../components/ui/skeleton';
import { Tabs, tabPanelProps } from '../../../components/ui/tabs';
import { useDemoState } from '../../../hooks/use-demo-state';
import { formatDateKeyLabel } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { BackToTop } from '../components/back-to-top';
import { DateStrip } from '../components/date-strip';
import { PlaneHeading } from '../components/plane-heading';
import {
  ScheduleByCinema,
  ScheduleByMovie,
  ScheduleSkeleton,
} from '../components/schedule-list';
import { EndTimeNote } from '../components/showtime-button';
import {
  CinemaSelect,
  FormatSelect,
  MovieSelect,
  TimeSlotSelect,
} from '../components/showtime-filter-bar';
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

const VIEW_TAB_ID = 'showtimes-view';

const VIEWS = [
  { value: 'movie', label: 'Theo phim' },
  { value: 'cinema', label: 'Theo rạp' },
] as const satisfies readonly { value: ShowtimeView; label: string }[];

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
    if (!showtimes.data || !cinemas.data) return <ScheduleSkeleton />;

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

    const View = filters.view === 'cinema' ? ScheduleByCinema : ScheduleByMovie;
    return (
      <div
        className={cn(
          'transition-opacity duration-150',
          showtimes.isPlaceholderData && 'opacity-60',
        )}
      >
        <View showtimes={showtimes.data} cinemas={cinemas.data} />
        <EndTimeNote className="mt-4" />
      </div>
    );
  }

  return (
    <>
      <title>Lịch chiếu · SkyCinema</title>
      <div className="page-container pt-5 pb-14 md:pt-7 md:pb-16">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          <PlaneHeading level={1}>Lịch chiếu</PlaneHeading>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:w-[44rem]">
            <CinemaSelect
              value={filters.cinemaId}
              onChange={(cinemaId) => update({ cinemaId })}
              className="col-span-2 sm:col-span-1"
            />
            <FormatSelect
              value={filters.format}
              onChange={(format) => update({ format })}
            />
            <TimeSlotSelect
              value={filters.timeSlot}
              onChange={(timeSlot) => update({ timeSlot })}
            />
          </div>
        </div>

        {dates.data ? (
          <DateStrip
            dates={dates.data}
            value={date}
            onChange={(day) => update({ date: day })}
            isEmpty={movie && ((day) => !movie.dates.includes(day))}
            className="mt-4"
          />
        ) : (
          <Skeleton className="mt-5 h-15 w-full max-w-2xl rounded-[14px]" />
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <Tabs
            items={VIEWS}
            value={filters.view}
            onValueChange={(view) => update({ view })}
            label="Cách xem lịch chiếu"
            idBase={VIEW_TAB_ID}
            variant="segmented"
            className="w-fit rounded-full [&>button]:rounded-full"
          />
          <MovieSelect
            movies={movies.data ?? []}
            value={movie?.id}
            onChange={(movieId) => update({ movieId })}
            className="w-full sm:w-72"
          />
          <Button
            variant="link"
            onClick={clearFilters}
            disabled={!canClear}
            className="min-h-11 text-[15px]"
          >
            Xóa bộ lọc
          </Button>
        </div>

        <p role="status" className="sr-only">
          {showtimes.data && !showtimes.isPlaceholderData
            ? `${showtimes.data.length} suất chiếu`
            : ''}
        </p>

        <div className="mt-5">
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
      <BackToTop />
    </>
  );
}
