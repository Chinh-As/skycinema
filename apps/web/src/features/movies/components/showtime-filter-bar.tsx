import { Clapperboard, Clock3, Film, MapPin } from 'lucide-react';
import { useCinemas } from '../hooks/use-showtimes';
import { SHOWTIME_FORMATS, TIME_SLOTS, type TimeSlot } from '../movie-filters';
import type { ShowtimeFormat, ShowtimeMovie } from '../types';
import { FilterSelect } from './filter-select';

type SelectProps<T> = {
  value: T | null | undefined;
  onChange: (value: T | null) => void;
  className?: string;
};

export function CinemaSelect(props: SelectProps<string>) {
  const cinemas = useCinemas();
  return (
    <FilterSelect
      {...props}
      label="Rạp"
      icon={MapPin}
      allLabel={cinemas.isPending ? 'Đang tải…' : 'Tất cả rạp'}
      disabled={cinemas.isPending}
    >
      {cinemas.data?.map((cinema) => (
        <option key={cinema.id} value={cinema.id}>
          {cinema.name}
        </option>
      ))}
    </FilterSelect>
  );
}

export function FormatSelect({
  formats = SHOWTIME_FORMATS,
  ...props
}: SelectProps<ShowtimeFormat> & { formats?: readonly ShowtimeFormat[] }) {
  return (
    <FilterSelect
      {...props}
      label="Định dạng"
      icon={Clapperboard}
      allLabel="Mọi định dạng"
    >
      {formats.map((format) => (
        <option key={format} value={format}>
          {format}
        </option>
      ))}
    </FilterSelect>
  );
}

export function TimeSlotSelect(props: SelectProps<TimeSlot>) {
  return (
    <FilterSelect
      {...props}
      label="Khung giờ"
      icon={Clock3}
      allLabel="Mọi khung giờ"
    >
      {TIME_SLOTS.map((slot) => (
        <option key={slot.value} value={slot.value}>
          {slot.label}
        </option>
      ))}
    </FilterSelect>
  );
}

export function MovieSelect({
  movies,
  ...props
}: SelectProps<string> & { movies: readonly ShowtimeMovie[] }) {
  return (
    <FilterSelect {...props} label="Phim" icon={Film} allLabel="Tất cả phim">
      {movies.map((movie) => (
        <option key={movie.id} value={movie.id}>
          {movie.title}
        </option>
      ))}
    </FilterSelect>
  );
}
