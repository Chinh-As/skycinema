import { CalendarClock } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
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
import { groupByCinema } from '../showtime-groups';
import type { MovieDetail, Showtime } from '../types';
import { DateStrip } from './date-strip';
import { PlaneHeading } from './plane-heading';
import { EndTimeNote } from './showtime-button';
import { CinemaSelect, FormatSelect } from './showtime-filter-bar';
import { CinemaRow } from './showtime-group';

type MovieShowtimesProps = {
  movie: MovieDetail;
  filters: ShowtimeFilters;
  onChange: (changes: Partial<ShowtimeFilters>) => void;
  headingRef: Ref<HTMLHeadingElement>;
};

function ShowtimesSection({
  headingRef,
  controls,
  children,
}: {
  headingRef: Ref<HTMLHeadingElement>;
  controls?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="showtimes" className="relative mt-8 md:mt-10">
      <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <PlaneHeading level={2} ref={headingRef} id="showtimes" tabIndex={-1}>
          Lịch chiếu
        </PlaneHeading>
        {controls}
      </div>
      {children}
    </section>
  );
}

export function MovieShowtimes({
  movie,
  filters,
  onChange,
  headingRef,
}: MovieShowtimesProps) {
  const dates = useShowtimeDates();
  const cinemas = useCinemas();
  const showtimes = useShowtimes({ movieId: movie.id });

  if (showtimes.data?.length === 0) {
    const comingSoon = movie.releaseState === 'coming-soon';
    return (
      <ShowtimesSection headingRef={headingRef}>
        <div className="glass-panel flex items-start gap-3 px-5 py-6 md:px-8">
          <CalendarClock
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-accent-foreground"
          />
          <div className="text-foreground">
            <p className="font-semibold">
              {comingSoon ? 'Chưa mở bán' : 'Chưa có lịch chiếu'}
            </p>
            <p className="mt-1">
              {comingSoon
                ? `Phim khởi chiếu ngày ${formatDate(`${movie.releaseDate}T12:00:00+07:00`)}.`
                : 'Suất mới của phim sẽ hiện ở đây khi rạp mở bán.'}
            </p>
          </div>
        </div>
      </ShowtimesSection>
    );
  }

  if (showtimes.isError || dates.isError || cinemas.isError) {
    return (
      <ShowtimesSection headingRef={headingRef}>
        <div className="glass-panel grid justify-items-start gap-3 p-6">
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
      </ShowtimesSection>
    );
  }

  if (!showtimes.data || !dates.data || !cinemas.data) {
    return (
      <ShowtimesSection headingRef={headingRef}>
        <SkeletonGroup label="Đang tải lịch chiếu" className="grid gap-5">
          <div className="flex gap-2.5 overflow-hidden">
            {Array.from({ length: 7 }, (_, index) => (
              <Skeleton
                key={index}
                className="h-15 w-19 shrink-0 rounded-[14px] lg:w-22"
              />
            ))}
          </div>
          <Skeleton className="h-36 rounded-[18px]" />
        </SkeletonGroup>
      </ShowtimesSection>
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
  const nextDate =
    dates.data.find((day) => day > (date ?? '') && matchingDates.has(day)) ??
    dates.data.find((day) => day !== date && matchingDates.has(day));
  const filtered = Boolean(filters.cinemaId || filters.format);

  return (
    <ShowtimesSection
      headingRef={headingRef}
      controls={
        <div className="grid grid-cols-2 gap-2.5 md:flex">
          <CinemaSelect
            value={filters.cinemaId}
            onChange={(cinemaId) => onChange({ cinemaId })}
            className="md:w-60"
          />
          <FormatSelect
            value={filters.format}
            formats={formats}
            onChange={(format) => onChange({ format })}
            className="md:w-48"
          />
        </div>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <DateStrip
          dates={dates.data}
          value={date}
          onChange={(day) => onChange({ date: day })}
          isEmpty={(day) => !matchingDates.has(day)}
        />
        {groups.length > 0 ? (
          <>
            {groups.map((group) => (
              <div key={group.cinema.id} className="glass-panel p-4 md:p-5">
                <CinemaRow group={group} />
              </div>
            ))}
            <EndTimeNote />
          </>
        ) : (
          <div className="glass-panel grid justify-items-start gap-3 px-5 py-6">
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
    </ShowtimesSection>
  );
}
