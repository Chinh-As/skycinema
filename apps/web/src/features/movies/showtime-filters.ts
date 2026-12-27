import {
  DATE_PATTERN,
  ID_PATTERN,
  pickAllowed,
  SHOWTIME_FORMATS,
  TIME_SLOTS,
  type TimeSlot,
} from './movie-filters';
import { toDateKey } from '../../lib/format';
import type { Showtime, ShowtimeFormat } from './types';

export const SHOWTIME_VIEWS = ['movie', 'cinema'] as const;
export type ShowtimeView = (typeof SHOWTIME_VIEWS)[number];

export type ShowtimeFilters = {
  movieId: string | null;
  cinemaId: string | null;
  date: string | null;
  format: ShowtimeFormat | null;
  timeSlot: TimeSlot | null;
  view: ShowtimeView;
};

const PARAMS = {
  movieId: 'movie',
  cinemaId: 'cinema',
  date: 'date',
  format: 'format',
  timeSlot: 'slot',
  view: 'view',
} as const satisfies Record<keyof ShowtimeFilters, string>;

export function parseShowtimeFilters(params: URLSearchParams): ShowtimeFilters {
  const movieId = params.get(PARAMS.movieId);
  const cinemaId = params.get(PARAMS.cinemaId);
  const date = params.get(PARAMS.date);
  return {
    movieId: movieId && ID_PATTERN.test(movieId) ? movieId : null,
    cinemaId: cinemaId && ID_PATTERN.test(cinemaId) ? cinemaId : null,
    date: date && DATE_PATTERN.test(date) ? date : null,
    format: pickAllowed(params.get(PARAMS.format), SHOWTIME_FORMATS),
    timeSlot: pickAllowed(
      params.get(PARAMS.timeSlot),
      TIME_SLOTS.map((slot) => slot.value),
    ),
    view: params.get(PARAMS.view) === 'cinema' ? 'cinema' : 'movie',
  };
}

export function applyShowtimeChanges(
  current: URLSearchParams,
  changes: Partial<ShowtimeFilters>,
) {
  const next = new URLSearchParams(current);
  for (const key of Object.keys(changes) as (keyof ShowtimeFilters)[]) {
    const value = changes[key];
    if (value && !(key === 'view' && value === 'movie')) {
      next.set(PARAMS[key], value);
    } else {
      next.delete(PARAMS[key]);
    }
  }
  return next;
}

export function isBookable(showtime: Showtime) {
  return !showtime.soldOut && !showtime.onlineBookingClosed;
}

export function firstShowtimeDate(showtimes: Showtime[]) {
  const first = showtimes.find(isBookable) ?? showtimes[0];
  return first ? toDateKey(first.startsAt) : null;
}

export function resolveDate(requested: string | null, dates: string[]) {
  return requested && dates.includes(requested)
    ? requested
    : (dates[0] ?? null);
}
