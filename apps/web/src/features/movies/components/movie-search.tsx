import { LoaderCircle, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { fieldControlClasses } from '../../../components/ui/input';
import { useDebouncedValue } from '../../../hooks/use-debounced-value';
import { normalizeSearchText } from '../../../lib/text';
import { cn } from '../../../lib/utils';
import { useMovieSuggestions } from '../hooks/use-movies';
import type { MovieListItem } from '../types';
import type { MovieLinkState } from './movie-card';
import { Poster } from './poster';

const DEBOUNCE_MS = 300;

function matchedPerson(movie: MovieListItem, q: string) {
  const term = normalizeSearchText(q);
  const titles = `${movie.title} ${movie.originalTitle ?? ''}`;
  if (normalizeSearchText(titles).includes(term)) return null;
  const find = (names: string | null) =>
    names
      ?.split(', ')
      .find((name) => ` ${normalizeSearchText(name)}`.includes(` ${term}`));
  const director = find(movie.director);
  if (director) return `Đạo diễn ${director}`;
  const actor = find(movie.cast);
  return actor ? `Diễn viên ${actor}` : null;
}

type MovieSearchProps = {
  value: string;
  onSearch: (q: string) => void;
  linkState?: MovieLinkState;
  className?: string;
};

export function MovieSearch({
  value,
  onSearch,
  linkState,
  className,
}: MovieSearchProps) {
  const navigate = useNavigate();
  const ids = useId();
  const listboxId = `${ids}-listbox`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const debounced = useDebouncedValue(text.trim(), DEBOUNCE_MS);
  const suggestions = useMovieSuggestions(debounced);
  const items = debounced ? (suggestions.data ?? []) : [];
  const showList = open && debounced.length > 0;
  const activeItem = showList ? items[activeIndex] : undefined;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText((current) => (current.trim() === value ? current : value));
  }, [value]);

  useEffect(() => {
    if (debounced !== value) onSearch(debounced);
  }, [debounced]);

  useEffect(() => {
    if (!activeItem) return;
    const node = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    );
    node?.scrollIntoView?.({ block: 'nearest' });
  }, [activeItem, activeIndex]);

  function changeText(next: string) {
    setText(next);
    setOpen(true);
    setActiveIndex(-1);
  }

  function choose(movieId: string) {
    setOpen(false);
    navigate(`/movies/${movieId}`, { state: linkState });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!showList) {
        setOpen(true);
        return;
      }
      if (items.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((current) =>
        current === -1 && step === -1
          ? items.length - 1
          : (current + step + items.length) % items.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (activeItem) {
        choose(activeItem.id);
        return;
      }
      setOpen(false);
      if (text.trim() !== value) onSearch(text.trim());
    } else if (event.key === 'Escape') {
      if (showList) {
        event.preventDefault();
        setOpen(false);
        setActiveIndex(-1);
      } else if (text) {
        event.preventDefault();
        setText('');
        onSearch('');
      }
    }
  }

  const statusText = !showList
    ? ''
    : suggestions.isFetching && items.length === 0
      ? 'Đang tìm…'
      : items.length === 0
        ? 'Không có phim khớp từ khóa'
        : `${items.length} gợi ý. Dùng phím lên, xuống để chọn.`;

  return (
    <div role="search" className={cn('grid gap-2', className)}>
      <label
        htmlFor={`${ids}-input`}
        className="text-base font-semibold text-foreground"
      >
        Tìm phim
      </label>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={inputRef}
          id={`${ids}-input`}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeItem ? `${ids}-option-${activeItem.id}` : undefined
          }
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
          placeholder="Tên phim, đạo diễn, diễn viên"
          value={text}
          onChange={(event) => changeText(event.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
          className={cn(fieldControlClasses, 'min-h-12 pr-11 pl-11')}
        />
        {suggestions.isFetching && showList ? (
          <LoaderCircle
            aria-hidden="true"
            className="absolute top-1/2 right-3.5 size-5 -translate-y-1/2 text-muted-foreground motion-safe:animate-spin"
          />
        ) : (
          text && (
            <button
              type="button"
              onClick={() => {
                setText('');
                onSearch('');
                inputRef.current?.focus();
              }}
              aria-label="Xóa từ khóa"
              className="absolute top-1/2 right-1 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )
        )}

        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label="Gợi ý phim"
          hidden={!showList}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-panel border border-border bg-card p-1.5 shadow-float"
        >
          {items.map((movie, index) => {
            const person = matchedPerson(movie, debounced);
            return (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={movie.id}
                id={`${ids}-option-${movie.id}`}
                data-index={index}
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(movie.id)}
                onMouseMove={() => setActiveIndex(index)}
                className="flex cursor-pointer items-center gap-3 rounded-control px-2 py-1.5 aria-selected:bg-accent"
              >
                <Poster
                  movie={movie}
                  className="w-9 shrink-0 rounded-[4px] [&_span]:hidden"
                />
                <span className="grid min-w-0">
                  <span className="truncate font-semibold text-foreground">
                    {movie.title}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {movie.releaseDate.slice(0, 4)}
                    {movie.releaseState === 'coming-soon' && ' · Sắp chiếu'}
                    {person && ` · ${person}`}
                  </span>
                </span>
              </li>
            );
          })}
          {items.length === 0 && (
            <li
              role="presentation"
              className="px-3 py-2.5 text-sm text-muted-foreground"
            >
              {suggestions.isFetching
                ? 'Đang tìm…'
                : 'Không có phim khớp từ khóa.'}
            </li>
          )}
        </ul>
      </div>
      <p role="status" className="sr-only">
        {statusText}
      </p>
    </div>
  );
}
