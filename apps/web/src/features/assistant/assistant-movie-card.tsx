import type { AssistantLanguage } from '@skycinema/contracts';
import { ArrowRight, ChevronRight, MapPin, Ticket } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';
import { Button } from '../../components/ui/button';
import { Poster } from '../movies/components/poster';
import { voiceOf } from './assistant-voice';
import type { AnswerMovie } from './types';

type MovieCardProps = {
  movie: AnswerMovie;
  language: AssistantLanguage;
  onNavigate: () => void;
};

function BookableMovie({ movie, language, onNavigate }: MovieCardProps) {
  const { duration, say } = voiceOf(language);
  const groupName = useId();
  const [selectedId, setSelectedId] = useState(movie.times[0]?.id);
  const selected =
    movie.times.find((time) => time.id === selectedId) ?? movie.times[0];
  const hasManyCinemas =
    new Set(movie.times.map((time) => time.cinema)).size > 1;
  if (!selected) return null;

  return (
    <article
      tabIndex={-1}
      aria-label={movie.title}
      className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3.5 rounded-2xl border border-border bg-accent/45 p-3 max-[359px]:grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[7.5rem_minmax(0,1fr)]"
    >
      <Link
        to={movie.to}
        onClick={onNavigate}
        tabIndex={-1}
        aria-hidden="true"
        className="self-start"
      >
        <Poster movie={movie} className="rounded-xl" />
      </Link>
      <div className="grid min-w-0 grid-cols-1 content-start gap-2.5 wrap-anywhere">
        <div className="grid gap-1">
          <h3 className="font-display text-xl leading-6 font-bold text-foreground">
            <Link
              to={movie.to}
              onClick={onNavigate}
              className="line-clamp-2 rounded-sm hover:underline hover:underline-offset-4"
            >
              {movie.title}
            </Link>
          </h3>
          {movie.localTitle && (
            <p lang="vi" className="text-sm leading-5 text-muted-foreground">
              {movie.localTitle}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {movie.ageRating} · {duration(movie.durationMinutes)}
          </p>
          {movie.genres && (
            <p className="line-clamp-1 text-sm text-muted-foreground">
              {movie.genres}
            </p>
          )}
          <p
            aria-live="polite"
            className="flex items-start gap-1.5 text-sm leading-5 text-foreground"
          >
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {selected.cinema}
          </p>
        </div>
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm font-semibold text-foreground">
            {movie.note ?? say('Giờ chiếu', 'Showtimes')}
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {movie.times.map((time) => (
              <label
                key={time.id}
                className="grid min-h-11 min-w-[4.25rem] cursor-pointer content-center justify-items-center rounded-xl border border-field bg-card px-2 py-1 text-foreground transition-colors has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
              >
                <input
                  type="radio"
                  name={groupName}
                  value={time.id}
                  checked={time.id === selected.id}
                  onChange={() => setSelectedId(time.id)}
                  className="sr-only"
                />
                <span className="text-[15px] leading-5 font-semibold tabular-nums">
                  {time.time}
                </span>
                <span className="text-xs leading-4">
                  {time.format}
                  {hasManyCinemas && (
                    <span> {time.cinema.replace(/^SkyCinema /, '')}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Button asChild className="w-full rounded-full px-3">
          <Link to={selected.to} onClick={onNavigate}>
            <Ticket aria-hidden="true" />
            {say('Chọn ghế lúc', 'Seats at')} {selected.time}
            <span className="sr-only">{selected.hint}</span>
            <ArrowRight aria-hidden="true" className="max-[359px]:hidden" />
          </Link>
        </Button>
        <Link
          to={movie.to}
          onClick={onNavigate}
          className="inline-flex min-h-11 items-center gap-1 justify-self-start text-sm font-semibold text-accent-foreground underline-offset-4 hover:underline"
        >
          {say('Đổi rạp hoặc ngày', 'Change cinema or day')}
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    </article>
  );
}

const ROW_CLASS =
  'flex w-full items-center gap-3 rounded-xl border border-border bg-card p-2 pr-3 text-left transition-colors hover:border-field hover:bg-accent';

function MovieRow({ movie, language }: Omit<MovieCardProps, 'onNavigate'>) {
  const { duration, say } = voiceOf(language);
  const [first] = movie.times;
  return (
    <>
      <Poster
        movie={movie}
        className="w-10 shrink-0 rounded-[4px] [&_span]:hidden"
      />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-semibold text-foreground">
          {movie.title}
        </span>
        <span className="text-xs leading-4 text-muted-foreground">
          {movie.ageRating} · {duration(movie.durationMinutes)} ·{' '}
          {first
            ? `${movie.note ? `${movie.note}, ` : ''}${first.time}`
            : (movie.note ?? say('Xem chi tiết', 'See details'))}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-foreground"
      />
    </>
  );
}

type AssistantMoviesProps = {
  movies: AnswerMovie[];
  language: AssistantLanguage;
  onNavigate: () => void;
};

export function AssistantMovies({
  movies,
  language,
  onNavigate,
}: AssistantMoviesProps) {
  const [activeId, setActiveId] = useState(
    movies.find((movie) => movie.times.length > 0)?.id,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const active = movies.find((movie) => movie.id === activeId);
  const others = movies.filter((movie) => movie.id !== activeId);

  const activate = (movieId: string) => {
    flushSync(() => setActiveId(movieId));
    listRef.current?.querySelector('article')?.focus();
  };

  return (
    <div ref={listRef} className="grid gap-2">
      {active && (
        <BookableMovie
          key={active.id}
          movie={active}
          language={language}
          onNavigate={onNavigate}
        />
      )}
      {others.length > 0 && (
        <>
          {active && (
            <p className="mt-1 text-sm font-semibold text-foreground">
              {voiceOf(language).say('Phim khác', 'Other movies')}
            </p>
          )}
          <ul className="grid gap-2">
            {others.map((movie) => (
              <li key={movie.id}>
                {movie.times.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => activate(movie.id)}
                    className={ROW_CLASS}
                  >
                    <MovieRow movie={movie} language={language} />
                  </button>
                ) : (
                  <Link
                    to={movie.to}
                    onClick={onNavigate}
                    className={ROW_CLASS}
                  >
                    <MovieRow movie={movie} language={language} />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
