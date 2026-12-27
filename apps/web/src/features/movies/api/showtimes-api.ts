import {
  scheduleListSchema,
  TIME_SLOT_HOURS,
  type ScheduleItem,
} from '@skycinema/contracts';
import { apiGet } from '@/lib/api';
import { toDateKey } from '@/lib/format';
import { allOptions } from '../../cinemas/api/scheduling-api';
import type { TimeSlot } from '../movie-filters';
import type {
  Cinema,
  NextShowtime,
  ShowtimeFormat,
  ShowtimeMovie,
  ShowtimeWithMovie,
} from '../types';

export type ShowtimeListParams = {
  cinemaId?: string | null;
  movieId?: string;
  date?: string | null;
  format?: ShowtimeFormat | null;
  timeSlot?: TimeSlot | null;
  fromDate?: string;
};

const NEXT_SHOWTIME_PAGE_SIZE = 20;

function loadPages(filters: URLSearchParams) {
  return allOptions(async (page) => {
    const search = new URLSearchParams(filters);
    search.set('pageSize', '100');
    search.set('page', String(page));
    return scheduleListSchema.parse(await apiGet('/showtimes?' + search));
  });
}

let pending: Promise<ScheduleItem[]> | undefined;
function loadAll() {
  pending ??= loadPages(new URLSearchParams()).finally(() => {
    pending = undefined;
  });
  return pending;
}

function hourText(hour: number) {
  return String(hour).padStart(2, '0') + ':00';
}

function toFilters({
  cinemaId,
  movieId,
  date,
  format,
  timeSlot,
}: ShowtimeListParams) {
  const filters = new URLSearchParams();
  if (cinemaId) filters.set('cinemaId', cinemaId);
  if (movieId) filters.set('movieId', movieId);
  if (date) filters.set('date', date);
  if (format) filters.set('format', format);
  if (timeSlot) {
    const [from, to] = TIME_SLOT_HOURS[timeSlot];
    if (from > 0) filters.set('fromTime', hourText(from));
    if (to < 24) filters.set('toTime', hourText(to));
  }
  return filters;
}

function toShowtime(row: ScheduleItem): ShowtimeWithMovie {
  return {
    id: row.id,
    cinemaId: row.cinemaId,
    movieId: row.movieId,
    roomName: row.roomName,
    format: row.format,
    startsAt: row.startsAtIso,
    endsAt: row.endsAtIso,
    priceFrom: row.minPriceVnd ?? 0,
    prices: row.prices,
    soldOut: false,
    onlineBookingClosed: row.onlineBookingClosed,
    movie: {
      id: row.movieId,
      title: row.movieTitle,
      ageRating: row.ageRating,
      durationMinutes: row.durationMinutes,
      posterUrl: row.posterUrl,
    },
  };
}

async function listCinemas(): Promise<Cinema[]> {
  const rows = await loadAll();
  return [
    ...new Map(
      rows.map((row) => [
        row.cinemaId,
        { id: row.cinemaId, name: row.cinemaName },
      ]),
    ).values(),
  ];
}

async function listDates(): Promise<string[]> {
  return [
    ...new Set((await loadAll()).map((row) => toDateKey(row.startsAtIso))),
  ];
}

async function listMovies(): Promise<ShowtimeMovie[]> {
  const movies = new Map<string, ShowtimeMovie>();
  for (const { movieId, movieTitle, startsAtIso } of await loadAll()) {
    const movie = movies.get(movieId) ?? {
      id: movieId,
      title: movieTitle,
      dates: [],
    };
    const date = toDateKey(startsAtIso);
    if (!movie.dates.includes(date)) movie.dates.push(date);
    movies.set(movieId, movie);
  }
  return [...movies.values()].sort((a, b) =>
    a.title.localeCompare(b.title, 'vi'),
  );
}

async function list(params: ShowtimeListParams): Promise<ShowtimeWithMovie[]> {
  const rows = await loadPages(toFilters(params));
  return rows
    .filter(
      (row) =>
        row.minPriceVnd !== null &&
        (!params.fromDate || toDateKey(row.startsAtIso) >= params.fromDate),
    )
    .map(toShowtime);
}

async function nextForMovie(movieId: string): Promise<NextShowtime | null> {
  for (let page = 1; ; page += 1) {
    const search = toFilters({ movieId });
    search.set('page', String(page));
    search.set('pageSize', String(NEXT_SHOWTIME_PAGE_SIZE));
    const { data, pagination } = scheduleListSchema.parse(
      await apiGet('/showtimes?' + search),
    );
    const next = data.find(
      (row) => row.minPriceVnd !== null && !row.onlineBookingClosed,
    );
    if (next) {
      return {
        id: next.id,
        startsAt: next.startsAtIso,
        cinemaName: next.cinemaName,
      };
    }
    if (data.length === 0 || page * pagination.pageSize >= pagination.total) {
      return null;
    }
  }
}

export const showtimesApi = {
  list,
  listCinemas,
  listDates,
  listMovies,
  nextForMovie,
};
