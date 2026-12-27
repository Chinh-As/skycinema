import { Button } from '../../../components/ui/button';
import { Field } from '../../../components/ui/field';
import { Select } from '../../../components/ui/select';
import { cn } from '../../../lib/utils';
import { useCinemas } from '../hooks/use-showtimes';
import { SHOWTIME_FORMATS, TIME_SLOTS, type TimeSlot } from '../movie-filters';
import type { ShowtimeFormat, ShowtimeMovie } from '../types';

export type ShowtimeFilterValue = {
  movieId?: string | null;
  cinemaId: string | null;
  format: ShowtimeFormat | null;
  timeSlot?: TimeSlot | null;
};

type ShowtimeFilterBarProps = {
  value: ShowtimeFilterValue;
  onChange: (changes: Partial<ShowtimeFilterValue>) => void;
  formats?: readonly ShowtimeFormat[];
  movies?: readonly ShowtimeMovie[];
  showTimeSlot?: boolean;
  onClear?: () => void;
  canClear?: boolean;
  className?: string;
};

export function ShowtimeFilterBar({
  value,
  onChange,
  formats = SHOWTIME_FORMATS,
  movies,
  showTimeSlot = false,
  onClear,
  canClear = false,
  className,
}: ShowtimeFilterBarProps) {
  const cinemas = useCinemas();

  return (
    <div
      className={cn(
        'grid grid-cols-2 items-end gap-x-3 gap-y-4 md:gap-x-4',
        showTimeSlot
          ? 'lg:grid-cols-[minmax(0,18rem)_repeat(3,minmax(0,13rem))_auto]'
          : 'sm:grid-cols-[repeat(2,minmax(0,13rem))]',
        className,
      )}
    >
      {movies && (
        <Field label="Phim" className="col-span-2 lg:col-span-1">
          {(control) => (
            <Select
              {...control}
              value={value.movieId ?? ''}
              onChange={(event) =>
                onChange({ movieId: event.target.value || null })
              }
            >
              <option value="">Tất cả phim</option>
              {movies.map((movie) => (
                <option key={movie.id} value={movie.id}>
                  {movie.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}

      <Field label="Rạp">
        {(control) => (
          <Select
            {...control}
            value={value.cinemaId ?? ''}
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

      <Field label="Định dạng">
        {(control) => (
          <Select
            {...control}
            value={value.format ?? ''}
            onChange={(event) =>
              onChange({
                format: (event.target.value || null) as ShowtimeFormat | null,
              })
            }
          >
            <option value="">Tất cả</option>
            {formats.map((format) => (
              <option key={format} value={format}>
                {format}
              </option>
            ))}
          </Select>
        )}
      </Field>

      {showTimeSlot && (
        <Field label="Khung giờ">
          {(control) => (
            <Select
              {...control}
              value={value.timeSlot ?? ''}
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
      )}

      {onClear && (
        <Button
          variant="link"
          onClick={onClear}
          disabled={!canClear}
          className="min-h-11 justify-self-start text-[15px]"
        >
          Xóa bộ lọc
        </Button>
      )}
    </div>
  );
}
