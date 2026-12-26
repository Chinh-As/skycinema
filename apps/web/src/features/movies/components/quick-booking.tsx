import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Clapperboard, Clock, MapPin } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { useBalloonClearance } from '../../../hooks/use-balloon-clearance';
import {
  formatDayMonth,
  formatDuration,
  formatPrice,
  formatTime,
  formatWeekday,
} from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { useCinemas, useShowtimes } from '../hooks/use-showtimes';
import type { Cinema, ShowtimeWithMovie } from '../types';
import { BookingPicker, type PickerOption } from './booking-picker';
import { Poster } from './poster';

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

type Step = 'cinema' | 'movie' | 'showtime';

function cinemaOptions(cinemas: Cinema[]): PickerOption[] {
  return cinemas.map((cinema) => ({
    id: cinema.id,
    text: cinema.name,
    content: cinema.name,
  }));
}

function movieOptions(movies: ShowtimeWithMovie['movie'][]): PickerOption[] {
  return movies.map((movie) => ({
    id: movie.id,
    text: movie.title,
    content: (
      <span className="flex items-center gap-3">
        <Poster movie={movie} className="w-10 shrink-0" />
        <span className="min-w-0">
          <span className="line-clamp-2 leading-5 font-semibold">
            {movie.title}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {movie.ageRating}, {formatDuration(movie.durationMinutes)}
          </span>
        </span>
      </span>
    ),
  }));
}

function showtimeOption(showtime: ShowtimeWithMovie): PickerOption {
  const blocked = showtime.onlineBookingClosed
    ? 'Ngừng bán online'
    : showtime.soldOut
      ? 'Hết chỗ'
      : null;
  return {
    id: showtime.id,
    text: formatTime(showtime.startsAt),
    disabled: blocked !== null,
    content: (
      <>
        <span className="block text-base leading-6 font-semibold tabular-nums">
          {formatTime(showtime.startsAt)}
        </span>
        <span className="block text-[13px] leading-5 text-muted-foreground">
          {blocked ?? `${showtime.format}, ${showtime.roomName}`}
        </span>
      </>
    ),
  };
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
  const sectionRef = useRef<HTMLElement>(null);
  useBalloonClearance(sectionRef);
  const [cinemaId, setCinemaId] = useState('');
  const [movieId, setMovieId] = useState('');
  const [showtimeId, setShowtimeId] = useState('');
  const [openStep, setOpenStep] = useState<Step | null>(null);
  const cinemaRef = useRef<HTMLButtonElement>(null);
  const movieRef = useRef<HTMLButtonElement>(null);
  const showtimeRef = useRef<HTMLButtonElement>(null);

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
  const cinema = cinemas.data?.find((item) => item.id === cinemaId);
  const movie = movies.find((item) => item.id === movieId);
  const failed = cinemas.isError || showtimes.isError;
  const missingStep: Step | null = !cinema
    ? 'cinema'
    : !movie
      ? 'movie'
      : !selected
        ? 'showtime'
        : null;

  function goTo(step: Step) {
    const trigger =
      step === 'cinema' ? cinemaRef : step === 'movie' ? movieRef : showtimeRef;
    trigger.current?.focus();
    setOpenStep(step);
  }

  function requestStep(step: Step) {
    if (step !== 'cinema' && !cinema) goTo('cinema');
    else if (step === 'showtime' && !movie) goTo('movie');
    else setOpenStep(step);
  }

  function closeStep(step: Step) {
    setOpenStep((current) => (current === step ? null : current));
  }

  function finishStep(next: Step | null, byPointer: boolean) {
    if (next && byPointer) goTo(next);
    else setOpenStep(null);
  }

  function selectCinema(id: string, byPointer: boolean) {
    if (id !== cinemaId) {
      setCinemaId(id);
      setMovieId('');
      setShowtimeId('');
    }
    finishStep('movie', byPointer);
  }

  function selectMovie(id: string, byPointer: boolean) {
    if (id !== movieId) {
      setMovieId(id);
      setShowtimeId('');
    }
    finishStep('showtime', byPointer);
  }

  function selectShowtime(id: string) {
    setShowtimeId(id);
    finishStep(null, false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected) navigate(`/showtimes/${selected.id}/seats`);
    else if (missingStep) goTo(missingStep);
  }

  function retry() {
    if (cinemas.isError) void cinemas.refetch();
    if (showtimes.isError) void showtimes.refetch();
  }

  return (
    <section
      id={id}
      aria-labelledby={`${ids}-title`}
      ref={sectionRef}
      className={cn('relative z-20 scroll-mt-40', className)}
    >
      <h2
        id={`${ids}-title`}
        className="pr-20 pl-1 font-display text-[28px] leading-tight text-foreground min-[360px]:text-[32px] md:pl-6 md:text-[44px] lg:pl-9 lg:text-[52px]"
      >
        Đặt vé nhanh
      </h2>

      <div className="relative mt-6 md:mt-5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-[17%] bottom-[calc(100%+44px)] hidden size-14 rounded-full bg-[url('/images/sky/moon.webp')] bg-contain shadow-[0_0_44px_12px_rgb(170_204_245/0.25)] lg:night:block"
        />
        <span
          aria-hidden="true"
          className="booking-balloon sky-anim pointer-events-none absolute right-5 bottom-[calc(100%-14px)] z-10 w-[72px] motion-safe:animate-[balloon-bob_5.6s_ease-in-out_infinite] md:right-10 md:w-24 lg:right-[5.5%] lg:bottom-[calc(100%-16px)] lg:w-[124px]"
        />
        <form
          onSubmit={handleSubmit}
          aria-describedby={`${ids}-hint`}
          className="sky-glass grid gap-1 rounded-[30px] p-3 md:grid-cols-2 md:gap-2 lg:min-h-[120px] lg:grid-cols-[1fr_1.12fr_1.12fr_auto] lg:items-center lg:gap-0 lg:rounded-[44px] lg:px-5"
        >
          <BookingPicker
            label="Rạp"
            icon={MapPin}
            placeholder={cinemas.isPending ? 'Đang tải rạp…' : 'Chọn rạp'}
            groups={[{ options: cinemaOptions(cinemas.data ?? []) }]}
            value={cinemaId}
            valueText={cinema?.name}
            open={openStep === 'cinema'}
            status={
              cinemas.isPending
                ? 'Đang tải rạp…'
                : cinemas.isError
                  ? 'Chưa tải được danh sách rạp.'
                  : undefined
            }
            triggerRef={cinemaRef}
            onOpen={() => requestStep('cinema')}
            onClose={() => closeStep('cinema')}
            onSelect={selectCinema}
          />
          <BookingPicker
            label="Phim"
            icon={Clapperboard}
            placeholder={cinema ? 'Chọn phim' : 'Chọn rạp trước'}
            groups={[{ options: movieOptions(movies) }]}
            value={movieId}
            valueText={movie?.title}
            open={openStep === 'movie'}
            muted={!cinema}
            status={
              showtimes.isError
                ? 'Chưa tải được phim của rạp này.'
                : !showtimesReady
                  ? 'Đang tải phim…'
                  : movies.length === 0
                    ? 'Rạp chưa có suất chiếu.'
                    : undefined
            }
            triggerRef={movieRef}
            panelClassName="lg:w-[380px]"
            onOpen={() => requestStep('movie')}
            onClose={() => closeStep('movie')}
            onSelect={selectMovie}
          />
          <BookingPicker
            label="Suất chiếu"
            icon={Clock}
            placeholder={movie ? 'Chọn suất' : 'Chọn phim trước'}
            groups={groupByDay(movieShowtimes).map(([label, items]) => ({
              label,
              options: items.map(showtimeOption),
            }))}
            value={showtimeId}
            valueText={
              selected &&
              `${formatTime(selected.startsAt)}, ${dayLabel(selected.startsAt)}`
            }
            open={openStep === 'showtime'}
            muted={!movie}
            layout="grid"
            triggerRef={showtimeRef}
            panelClassName="md:w-[440px] lg:right-0 lg:left-auto"
            onOpen={() => requestStep('showtime')}
            onClose={() => closeStep('showtime')}
            onSelect={selectShowtime}
          />
          <Button
            type="submit"
            size="lg"
            className="min-h-14 rounded-full px-7 text-[17px] max-lg:mt-1 lg:ml-3 lg:min-h-[60px]"
          >
            Chọn ghế
            <ArrowRight aria-hidden="true" className="size-5!" />
          </Button>
        </form>
      </div>

      <div
        id={`${ids}-hint`}
        aria-live="polite"
        className="mt-4 flex min-h-6 flex-wrap items-center justify-center gap-x-2 px-2 text-center text-[15px] leading-6 font-semibold text-foreground"
      >
        {failed ? (
          <>
            <span>Không tải được dữ liệu đặt vé.</span>
            <Button variant="link" onClick={retry}>
              Thử lại
            </Button>
          </>
        ) : (
          selected && (
            <span>
              {dayLabel(selected.startsAt)} lúc {formatTime(selected.startsAt)},{' '}
              {selected.roomName}, {selected.format}, giá từ{' '}
              {formatPrice(selected.priceFrom)}
            </span>
          )
        )}
      </div>
    </section>
  );
}
