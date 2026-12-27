import { CalendarClock } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';
import { formatDate, formatDateKeyLabel, toDateKey } from '../../../lib/format';
import {
  useCinemas,
  useShowtimeDates,
  useShowtimes,
} from '../hooks/use-showtimes';
import { SHOWTIME_FORMATS } from '../movie-filters';
import {
  firstShowtimeDate,
  resolveDate,
  type ShowtimeFilters,
} from '../showtime-filters';
import type { MovieDetail, Showtime } from '../types';
import { DateStrip } from './date-strip';
import { EndTimeNote } from './showtime-button';
import { ShowtimeFilterBar } from './showtime-filter-bar';
import { groupByCinema, ShowtimeGroups } from './showtime-group';

type MovieShowtimesProps = {
  movie: MovieDetail;
  filters: ShowtimeFilters;
  onChange: (changes: Partial<ShowtimeFilters>) => void;
};

export function MovieShowtimes({
  movie,
  filters,
  onChange,
}: MovieShowtimesProps) {
  const dates = useShowtimeDates();
  const cinemas = useCinemas();
  const showtimes = useShowtimes({ movieId: movie.id });

  if (movie.releaseState === 'coming-soon' && showtimes.data?.length === 0) {
    return (
      <div className="flex items-start gap-3 rounded-panel bg-accent px-5 py-6 md:px-8">
        <CalendarClock
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-accent-foreground"
        />
        <div>
          <p className="font-semibold text-foreground">Chưa mở bán</p>
          <p className="mt-1 text-foreground">
            Phim khởi chiếu ngày{' '}
            {formatDate(`${movie.releaseDate}T12:00:00+07:00`)}.
          </p>
        </div>
      </div>
    );
  }

  if (showtimes.isError || dates.isError || cinemas.isError) {
    return (
      <div className="grid justify-items-start gap-3 rounded-panel border border-border bg-card p-6">
        <p className="text-foreground">Chưa tải được lịch chiếu của phim.</p>
        <Button
          variant="secondary"
          onClick={() => {
            void showtimes.refetch();
            void dates.refetch();
            void cinemas.refetch();
          }}
        >
          Thử lại
        </Button>
      </div>
    );
  }

  if (!showtimes.data || !dates.data || !cinemas.data) {
    return (
      <SkeletonGroup label="Đang tải lịch chiếu" className="grid gap-5">
        <div className="flex flex-wrap gap-2.5">
          {Array.from({ length: 7 }, (_, index) => (
            <Skeleton key={index} className="h-14 w-20" />
          ))}
        </div>
        <Skeleton className="h-11 w-full max-w-md" />
        <div className="grid grid-cols-2 gap-3 sm:flex">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-20 sm:w-34" />
          ))}
        </div>
      </SkeletonGroup>
    );
  }

  const all = showtimes.data;
  const date = resolveDate(filters.date ?? firstShowtimeDate(all), dates.data);
  const formats = SHOWTIME_FORMATS.filter((format) =>
    all.some((showtime) => showtime.format === format),
  );
  const matches = (showtime: Showtime) =>
    (!filters.cinemaId || showtime.cinemaId === filters.cinemaId) &&
    (!filters.format || showtime.format === filters.format);
  const onDate = (showtime: Showtime, day: string | null) =>
    toDateKey(showtime.startsAt) === day;

  const groups = groupByCinema(
    all.filter((showtime) => onDate(showtime, date) && matches(showtime)),
    cinemas.data,
  );
  const matchingDates = new Set(
    all.filter(matches).map((showtime) => toDateKey(showtime.startsAt)),
  );
  const nextDate = dates.data.find(
    (day) => day !== date && matchingDates.has(day),
  );
  const filtered = Boolean(filters.cinemaId || filters.format);

  return (
    <div className="grid gap-6">
      <DateStrip
        dates={dates.data}
        value={date}
        onChange={(day) => onChange({ date: day })}
        isEmpty={(day) => !matchingDates.has(day)}
      />
      <ShowtimeFilterBar
        value={filters}
        formats={formats}
        onChange={onChange}
      />
      {groups.length > 0 ? (
        <>
          <EndTimeNote />
          <ShowtimeGroups groups={groups} />
        </>
      ) : (
        <div className="grid justify-items-start gap-3 rounded-panel border border-dashed border-border bg-card px-5 py-6">
          <p className="text-foreground">
            Không có suất chiếu vào{' '}
            {date ? formatDateKeyLabel(date) : 'ngày này'}
            {filtered ? ' với bộ lọc đã chọn' : ''}.
          </p>
          <div className="flex flex-wrap gap-3">
            {nextDate && (
              <Button
                variant="secondary"
                onClick={() => onChange({ date: nextDate })}
              >
                Xem {formatDateKeyLabel(nextDate)}
              </Button>
            )}
            {filtered && (
              <Button
                variant="ghost"
                onClick={() => onChange({ cinemaId: null, format: null })}
              >
                Xóa bộ lọc
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
