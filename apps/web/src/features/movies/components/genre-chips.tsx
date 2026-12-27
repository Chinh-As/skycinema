import { genreLabel } from '@skycinema/contracts';
import { ChevronDown } from 'lucide-react';
import { Popover } from '../../../components/ui/popover';
import { cn } from '../../../lib/utils';
import { splitGenres } from '../genres';
import { useGenres } from '../hooks/use-movies';
import type { Genre } from '../types';
import { FilterChip } from './filter-chip';
import { pillClasses, pillTones } from './pill-styles';

type GenreChipsProps = {
  value: readonly string[];
  onChange: (genreIds: string[]) => void;
  className?: string;
};

export function GenreChips({ value, onChange, className }: GenreChipsProps) {
  const { data: genres = [] } = useGenres();
  const { shown, rest } = splitGenres(genres, value);
  const common = shown.filter((genre) => !rest.includes(genre));
  const picked = shown.filter((genre) => rest.includes(genre));

  function toggle(genreId: string) {
    onChange(
      value.includes(genreId)
        ? value.filter((id) => id !== genreId)
        : [...value, genreId],
    );
  }

  const renderChip = (genre: Genre, chipClassName?: string) => (
    <FilterChip
      key={genre.id}
      pressed={value.includes(genre.id)}
      onClick={() => toggle(genre.id)}
      className={chipClassName}
    >
      {genreLabel(genre.name)}
    </FilterChip>
  );

  return (
    <div
      role="group"
      aria-label="Thể loại"
      className={cn(
        'flex min-h-11 min-w-0 items-start gap-2 lg:flex-wrap',
        className,
      )}
    >
      <div className="-m-1 flex min-w-0 gap-2 overflow-x-auto p-1 [scrollbar-width:none] lg:contents">
        <FilterChip pressed={value.length === 0} onClick={() => onChange([])}>
          Tất cả
        </FilterChip>
        {picked.map((genre) => renderChip(genre, 'lg:order-2'))}
        {common.map((genre) => renderChip(genre))}
      </div>
      {rest.length > 0 && (
        <div className="shrink-0 lg:order-1">
          <Popover
            panelClassName="w-[min(20rem,calc(100vw-2rem))] p-3 lg:right-auto lg:left-0"
            renderTrigger={(trigger) => (
              <button
                type="button"
                className={cn(
                  pillClasses,
                  pillTones.glass,
                  picked.length > 0 && 'border-primary',
                )}
                {...trigger}
              >
                Thêm{picked.length > 0 && ` (${picked.length})`}
                <span className="sr-only"> thể loại</span>
                <ChevronDown aria-hidden="true" className="size-4" />
              </button>
            )}
          >
            {() => (
              <div
                role="group"
                aria-label="Thể loại khác"
                className="flex flex-wrap gap-2"
              >
                {rest.map((genre) =>
                  renderChip(genre, 'max-w-full whitespace-normal'),
                )}
              </div>
            )}
          </Popover>
        </div>
      )}
    </div>
  );
}
