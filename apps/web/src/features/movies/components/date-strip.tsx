import {
  formatDayMonth,
  formatWeekday,
  fromDateKey,
} from '../../../lib/format';
import { cn } from '../../../lib/utils';

type DateStripProps = {
  dates: string[];
  value: string | null;
  onChange: (date: string) => void;
  isEmpty?: (date: string) => boolean;
  className?: string;
};

export function DateStrip({
  dates,
  value,
  onChange,
  isEmpty,
  className,
}: DateStripProps) {
  return (
    <div
      role="group"
      aria-label="Chọn ngày chiếu"
      className={cn(
        'grid grid-cols-4 gap-2 sm:flex sm:flex-wrap sm:gap-2.5',
        className,
      )}
    >
      {dates.map((date) => {
        const selected = date === value;
        const empty = isEmpty?.(date) ?? false;
        const day = fromDateKey(date);
        return (
          <button
            key={date}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(date)}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center rounded-control border px-2 py-1.5 leading-tight transition-colors duration-150 sm:w-20',
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : empty
                  ? 'border-dashed border-border bg-transparent text-muted-foreground hover:border-field'
                  : 'border-border bg-card text-foreground hover:border-field hover:bg-accent',
            )}
          >
            <span className="text-[13px]">{formatWeekday(day)}</span>
            <span
              className={cn(
                'text-lg tabular-nums',
                empty && !selected ? 'font-normal' : 'font-semibold',
              )}
            >
              {formatDayMonth(day)}
            </span>
            {empty && <span className="sr-only">, không có suất chiếu</span>}
          </button>
        );
      })}
    </div>
  );
}
