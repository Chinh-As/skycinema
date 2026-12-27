import { SlidersHorizontal, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Field } from '../../../components/ui/field';
import { Popover } from '../../../components/ui/popover';
import { Select } from '../../../components/ui/select';
import { cn } from '../../../lib/utils';
import { useCinemas, useShowtimeDates } from '../hooks/use-showtimes';
import {
  activeShowtimeConditions,
  CLEARED_SHOWTIME_FILTERS,
  dateOptionLabel,
  SHOWTIME_CONDITIONS,
  SHOWTIME_FORMATS,
  TIME_SLOTS,
  usesShowtimeFilters,
  type MovieFilters,
  type ShowtimeCondition,
  type TimeSlot,
} from '../movie-filters';
import type { Cinema } from '../types';
import { FilterChip } from './filter-chip';
import { pillClasses, pillTones } from './pill-styles';

type Conditions = Pick<MovieFilters, ShowtimeCondition>;

type FilterProps = {
  filters: MovieFilters;
  onChange: (changes: Partial<Conditions>) => void;
};

function conditionLabel(
  key: ShowtimeCondition,
  filters: Conditions,
  cinemas: readonly Cinema[],
) {
  if (key === 'cinemaId') {
    const cinema = cinemas.find(({ id }) => id === filters.cinemaId);
    return cinema?.name.replace(/^SkyCinema\s+/, '') ?? 'Rạp đã chọn';
  }
  if (key === 'date') return dateOptionLabel(filters.date ?? '').split(',')[0];
  if (key === 'format') return filters.format;
  return TIME_SLOTS.find(({ value }) => value === filters.timeSlot)?.label;
}

function FilterForm({
  initial,
  onApply,
}: {
  initial: Conditions;
  onApply: (conditions: Conditions) => void;
}) {
  const cinemas = useCinemas();
  const dates = useShowtimeDates();
  const [draft, setDraft] = useState(initial);

  const change = (changes: Partial<Conditions>) =>
    setDraft((current) => ({ ...current, ...changes }));

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(draft);
  }

  return (
    <form
      aria-label="Bộ lọc theo suất chiếu"
      onSubmit={handleSubmit}
      className="grid gap-4 sm:grid-cols-2"
    >
      <Field label="Rạp">
        {(control) => (
          <Select
            {...control}
            value={draft.cinemaId ?? ''}
            disabled={cinemas.isPending}
            onChange={(event) =>
              change({ cinemaId: event.target.value || null })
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
            value={draft.date ?? ''}
            disabled={dates.isPending}
            onChange={(event) => change({ date: event.target.value || null })}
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

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-foreground">
          Định dạng
        </legend>
        <div className="flex flex-wrap gap-2">
          {SHOWTIME_FORMATS.map((format) => (
            <FilterChip
              key={format}
              pressed={draft.format === format}
              onClick={() =>
                change({ format: draft.format === format ? null : format })
              }
            >
              {format}
            </FilterChip>
          ))}
        </div>
      </fieldset>

      <Field label="Khung giờ">
        {(control) => (
          <Select
            {...control}
            value={draft.timeSlot ?? ''}
            onChange={(event) =>
              change({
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

      <div className="flex justify-end gap-3 border-t border-border pt-4 sm:col-span-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setDraft(CLEARED_SHOWTIME_FILTERS)}
        >
          Đặt lại
        </Button>
        <Button type="submit">Áp dụng</Button>
      </div>
    </form>
  );
}

export function MovieFilterButton({ filters, onChange }: FilterProps) {
  const count = activeShowtimeConditions(filters).length;
  const enabled = usesShowtimeFilters(filters);

  return (
    <Popover
      panelClassName="w-[min(34rem,calc(100vw-2rem))] bg-card/90 p-5 backdrop-blur-xl"
      renderTrigger={(trigger) => (
        <button
          type="button"
          disabled={!enabled}
          title={enabled ? undefined : 'Phim sắp chiếu chưa lọc theo suất'}
          className={cn(
            pillClasses,
            'min-h-12 gap-2 border-field bg-card px-5 text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:border-border disabled:text-locked-foreground disabled:hover:bg-card md:min-h-12',
          )}
          {...trigger}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          Bộ lọc{count > 0 && ` (${count})`}
        </button>
      )}
    >
      {(close) => (
        <FilterForm
          initial={{
            cinemaId: filters.cinemaId,
            date: filters.date,
            format: filters.format,
            timeSlot: filters.timeSlot,
          }}
          onApply={(conditions) => {
            onChange(conditions);
            close();
          }}
        />
      )}
    </Popover>
  );
}

export function ActiveConditions({ filters, onChange }: FilterProps) {
  const cinemas = useCinemas();
  const active = activeShowtimeConditions(filters);

  if (!usesShowtimeFilters(filters)) {
    return SHOWTIME_CONDITIONS.some((key) => filters[key] !== null) ? (
      <p className="text-sm text-muted-foreground">
        Bộ lọc theo suất đang tạm ngưng vì phim sắp chiếu chưa có đủ lịch.
      </p>
    ) : null;
  }
  if (active.length === 0) return null;

  return (
    <div
      role="group"
      aria-label="Bộ lọc đang áp dụng"
      className="flex flex-wrap items-center gap-2"
    >
      {active.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange({ [key]: null })}
          className={cn(
            pillClasses,
            pillTones.glass,
            'max-w-full pr-3 text-left whitespace-normal',
          )}
        >
          <span className="sr-only">Bỏ lọc </span>
          {conditionLabel(key, filters, cinemas.data ?? [])}
          <X aria-hidden="true" className="size-4 shrink-0" />
        </button>
      ))}
      <Button
        variant="link"
        onClick={() => onChange(CLEARED_SHOWTIME_FILTERS)}
        className="min-h-11 px-2"
      >
        Xóa tất cả
      </Button>
    </div>
  );
}
