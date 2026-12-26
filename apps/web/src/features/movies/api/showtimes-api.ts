import {
  scheduleListSchema,
  TIME_SLOT_HOURS,
  type ScheduleItem,
} from '@skycinema/contracts';
import { apiGet } from '@/lib/api';
import { toDateKey } from '@/lib/format';
import { allOptions } from '../../cinemas/api/scheduling-api';
import type { TimeSlot } from '../movie-filters';
import type { Cinema, ShowtimeFormat, ShowtimeWithMovie } from '../types';

export type ShowtimeListParams = {
  cinemaId?: string | null;
  movieId?: string;
  date?: string | null;
  format?: ShowtimeFormat | null;
  timeSlot?: TimeSlot | null;
  fromDate?: string;
};

export type NextShowtime = {
  id: string;
  startsAt: string;
  cinemaName: string;
};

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
    priceFrom: row.minPriceVnd ?? 0,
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
  const search = new URLSearchParams({ movieId, page: '1', pageSize: '20' });
  const { data } = scheduleListSchema.parse(
    await apiGet('/showtimes?' + search),
  );
  const next = data.find(
    (row) => row.minPriceVnd !== null && !row.onlineBookingClosed,
  );
  return next
    ? { id: next.id, startsAt: next.startsAtIso, cinemaName: next.cinemaName }
    : null;
}

export const showtimesApi = { list, listCinemas, listDates, nextForMovie };
