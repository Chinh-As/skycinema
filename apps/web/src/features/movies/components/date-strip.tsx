import { CalendarDays, ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  formatDayMonth,
  formatWeekday,
  fromDateKey,
  toDateKey,
} from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { pillTones } from './pill-styles';

const COLLAPSED_DAYS = 7;

const TILE =
  'flex min-h-15 shrink-0 flex-col items-center justify-center rounded-[14px] border px-2 py-1.5 leading-tight transition-colors duration-200';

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
  const [expanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const today = toDateKey(new Date());
  const hiddenCount = Math.max(dates.length - COLLAPSED_DAYS, 0);
  const showAll =
    expanded || (value !== null && dates.indexOf(value) >= COLLAPSED_DAYS);

  useEffect(() => {
    const list = listRef.current;
    const tile = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !tile || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft =
      tile.offsetLeft - (list.clientWidth - tile.offsetWidth) / 2;
  }, [value, dates]);

  return (
    <div
      ref={listRef}
      role="group"
      aria-label="Chọn ngày chiếu"
      className={cn(
        'relative -m-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible lg:gap-2.5',
        className,
      )}
    >
      {dates.map((date, index) => {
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
              TILE,
              'w-19 lg:w-22',
              selected
                ? pillTones.selected
                : empty
                  ? 'border-dashed border-field bg-transparent text-muted-foreground hover:bg-glass-chip'
                  : pillTones.glass,
              index >= COLLAPSED_DAYS && !showAll && 'sm:hidden',
            )}
          >
            <span className="text-[13px] whitespace-nowrap">
              {date === today ? 'Hôm nay' : formatWeekday(day)}
            </span>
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
      {hiddenCount > 0 && !(showAll && !expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className={cn(
            TILE,
            pillTones.glass,
            'hidden gap-0.5 px-3.5 text-[13px] font-semibold sm:flex',
          )}
        >
          {expanded ? (
            <ChevronLeft aria-hidden="true" className="size-5" />
          ) : (
            <CalendarDays aria-hidden="true" className="size-5" />
          )}
          {expanded ? 'Thu gọn' : `Thêm ${hiddenCount} ngày`}
        </button>
      )}
    </div>
  );
}
