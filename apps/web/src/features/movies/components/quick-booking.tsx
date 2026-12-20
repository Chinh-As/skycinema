import { useId, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { Select } from '../../../components/ui/select';
import {
  formatDayMonth,
  formatPrice,
  formatTime,
  formatWeekday,
} from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { useCinemas, useShowtimes } from '../hooks/use-showtimes';
import type { ShowtimeWithMovie } from '../types';

const LOCKED_HINT = 'Chọn rạp, phim và suất để tiếp tục.';

function dayLabel(startsAt: string) {
  return `${formatWeekday(startsAt)} ${formatDayMonth(startsAt)}`;
}

function groupByDay(showtimes: ShowtimeWithMovie[]) {
  const groups = new Map<string, ShowtimeWithMovie[]>();
  for (const showtime of showtimes) {
    const label = dayLabel(showtime.startsAt);
    groups.set(label, [...(groups.get(label) ?? []), showtime]);
  }
  return [...groups.entries()];
}

export function QuickBooking({
  id,
  className,
}: {
  id?: string;
  className?: string;
}) {
  const navigate = useNavigate();
  const ids = useId();
  const [cinemaId, setCinemaId] = useState('');
  const [movieId, setMovieId] = useState('');
  const [showtimeId, setShowtimeId] = useState('');

  const cinemas = useCinemas();
  const showtimes = useShowtimes({ cinemaId }, { enabled: cinemaId !== '' });
  const showtimeData = showtimes.isPlaceholderData ? undefined : showtimes.data;
  const showtimesReady = showtimeData !== undefined;

  const movies = useMemo(() => {
    const byId = new Map<string, ShowtimeWithMovie['movie']>();
    for (const showtime of showtimeData ?? []) {
      byId.set(showtime.movie.id, showtime.movie);
    }
    return [...byId.values()].sort((a, b) =>
      a.title.localeCompare(b.title, 'vi'),
    );
  }, [showtimeData]);

  const movieShowtimes = useMemo(
    () =>
      (showtimeData ?? []).filter((showtime) => showtime.movieId === movieId),
    [showtimeData, movieId],
  );

  const selected = movieShowtimes.find(
    (showtime) =>
      showtime.id === showtimeId &&
      !showtime.soldOut &&
      !showtime.onlineBookingClosed,
  );
  const loadingShowtimes = cinemaId !== '' && !showtimesReady;
  const failed = cinemas.isError || showtimes.isError;

  function handleCinemaChange(value: string) {
    setCinemaId(value);
    setMovieId('');
    setShowtimeId('');
  }

  function handleMovieChange(value: string) {
    setMovieId(value);
    setShowtimeId('');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected) navigate(`/showtimes/${selected.id}/seats`);
  }

  function retry() {
    if (cinemas.isError) void cinemas.refetch();
    if (showtimes.isError) void showtimes.refetch();
  }

  return (
    <section
      id={id}
      aria-labelledby={`${ids}-title`}
      className={cn(
        'scroll-mt-24 rounded-panel border border-border bg-card p-4 shadow-panel md:p-5 lg:p-6',
        className,
      )}
    >
      <h2
        id={`${ids}-title`}
        className="font-display text-2xl leading-tight text-foreground md:text-[28px]"
      >
        Đặt vé nhanh
      </h2>
      <form
        onSubmit={handleSubmit}
        aria-describedby={`${ids}-hint`}
        className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,14rem)]"
      >
        <div>
          <label htmlFor={`${ids}-cinema`} className="sr-only">
            Rạp
          </label>
          <Select
            id={`${ids}-cinema`}
            value={cinemaId}
            disabled={cinemas.isPending || cinemas.isError}
            onChange={(event) => handleCinemaChange(event.target.value)}
          >
            <option value="">
              {cinemas.isPending ? 'Đang tải rạp…' : 'Chọn rạp'}
            </option>
            {cinemas.data?.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>
                {cinema.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor={`${ids}-movie`} className="sr-only">
            Phim
          </label>
          <Select
            id={`${ids}-movie`}
            value={movieId}
            disabled={!showtimesReady || movies.length === 0}
            onChange={(event) => handleMovieChange(event.target.value)}
          >
            <option value="">
              {loadingShowtimes
                ? 'Đang tải phim…'
                : showtimesReady && movies.length === 0
                  ? 'Rạp chưa có suất chiếu'
                  : 'Chọn phim'}
            </option>
            {movies.map((movie) => (
              <option key={movie.id} value={movie.id}>
                {movie.title} ({movie.ageRating})
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor={`${ids}-showtime`} className="sr-only">
            Suất chiếu
          </label>
          <Select
            id={`${ids}-showtime`}
            value={showtimeId}
            disabled={movieId === ''}
            onChange={(event) => setShowtimeId(event.target.value)}
          >
            <option value="">Chọn suất</option>
            {groupByDay(movieShowtimes).map(([label, items]) => (
              <optgroup key={label} label={label}>
                {items.map((showtime) => (
                  <option
                    key={showtime.id}
                    value={showtime.id}
                    disabled={showtime.soldOut || showtime.onlineBookingClosed}
                  >
                    {formatTime(showtime.startsAt)} · {showtime.format} ·{' '}
                    {showtime.roomName}
                    {showtime.onlineBookingClosed
                      ? ' · Ngừng bán online'
                      : showtime.soldOut
                        ? ' · Hết chỗ'
                        : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>

        <Button
          type="submit"
          disabled={!selected}
          className="disabled:bg-locked disabled:text-locked-foreground disabled:opacity-100"
        >
          Chọn ghế
        </Button>
      </form>

      <div
        id={`${ids}-hint`}
        aria-live="polite"
        className="mt-3 flex min-h-5 flex-wrap items-center gap-x-2 text-sm text-muted-foreground md:justify-end"
      >
        {failed ? (
          <>
            <span className="text-destructive">
              Không tải được dữ liệu đặt vé.
            </span>
            <Button variant="link" onClick={retry}>
              Thử lại
            </Button>
          </>
        ) : selected ? (
          <span>
            {dayLabel(selected.startsAt)} · {formatTime(selected.startsAt)} ·{' '}
            {selected.roomName} · {selected.format} · từ{' '}
            {formatPrice(selected.priceFrom)}
          </span>
        ) : (
          <span>{LOCKED_HINT}</span>
        )}
      </div>
    </section>
  );
}
