import { Field } from '../../../components/ui/field';
import { Select } from '../../../components/ui/select';
import { Button } from '../../../components/ui/button';
import { cn } from '../../../lib/utils';
import { useGenres } from '../hooks/use-movies';
import { useCinemas, useShowtimeDates } from '../hooks/use-showtimes';
import {
  dateOptionLabel,
  SHOWTIME_FORMATS,
  TIME_SLOTS,
  type MovieFilters as Filters,
  type TimeSlot,
} from '../movie-filters';
import type { ShowtimeFormat } from '../types';

type MovieFiltersProps = {
  filters: Filters;
  onChange: (changes: Partial<Filters>) => void;
  onClear: () => void;
  canClear: boolean;
  className?: string;
};

export function MovieFilters({
  filters,
  onChange,
  onClear,
  canClear,
  className,
}: MovieFiltersProps) {
  const genres = useGenres();
  const cinemas = useCinemas();
  const dates = useShowtimeDates();

  return (
    <div
      role="group"
      aria-labelledby="movie-filters-title"
      className={cn(
        'grid grid-cols-2 items-end gap-x-3 gap-y-4 md:gap-x-4 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]',
        className,
      )}
    >
      <h2
        id="movie-filters-title"
        className="self-center font-display text-2xl leading-tight text-foreground lg:sr-only"
      >
        Bộ lọc
      </h2>
      <Button
        variant="link"
        onClick={onClear}
        disabled={!canClear}
        className="min-h-11 justify-self-end text-[15px] lg:order-last"
      >
        Xóa bộ lọc
      </Button>

      <Field label="Thể loại" className="col-span-2 lg:col-span-1">
        {(control) => (
          <Select
            {...control}
            value={filters.genreId ?? ''}
            disabled={genres.isPending}
            onChange={(event) =>
              onChange({ genreId: event.target.value || null })
            }
          >
            <option value="">
              {genres.isPending ? 'Đang tải…' : 'Tất cả thể loại'}
            </option>
            {genres.data?.map((genre) => (
              <option key={genre.id} value={genre.id}>
                {genre.name}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field label="Rạp">
        {(control) => (
          <Select
            {...control}
            value={filters.cinemaId ?? ''}
            disabled={cinemas.isPending}
            onChange={(event) =>
              onChange({ cinemaId: event.target.value || null })
            }
          >
            <option value="">
              {cinemas.isPending ? 'Đang tải…' : 'Tất cả rạp'}
            </option>
            {cinemas.data?.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>
                {cinema.name}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field label="Ngày chiếu">
        {(control) => (
          <Select
            {...control}
            value={filters.date ?? ''}
            disabled={dates.isPending}
            onChange={(event) => onChange({ date: event.target.value || null })}
          >
            <option value="">Mọi ngày</option>
            {dates.data?.map((date) => (
              <option key={date} value={date}>
                {dateOptionLabel(date)}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field label="Định dạng">
        {(control) => (
          <Select
            {...control}
            value={filters.format ?? ''}
            onChange={(event) =>
              onChange({
                format: (event.target.value || null) as ShowtimeFormat | null,
              })
            }
          >
            <option value="">Tất cả</option>
            {SHOWTIME_FORMATS.map((format) => (
              <option key={format} value={format}>
                {format}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field label="Khung giờ">
        {(control) => (
          <Select
            {...control}
            value={filters.timeSlot ?? ''}
            onChange={(event) =>
              onChange({
                timeSlot: (event.target.value || null) as TimeSlot | null,
              })
            }
          >
            <option value="">Mọi khung giờ</option>
            {TIME_SLOTS.map((slot) => (
              <option key={slot.value} value={slot.value}>
                {slot.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
}
