import {
  scheduleListSchema,
  seatAvailabilityResponseSchema,
  showtimeOptionsResponseSchema,
  TIME_SLOT_HOURS,
  type ScheduleItem,
  type SeatAvailability,
  type ShowtimeOptionsDto,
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

let pending: Promise<ShowtimeOptionsDto> | undefined;
function loadOptions() {
  pending ??= apiGet('/movies/showtime-options')
    .then((body) => showtimeOptionsResponseSchema.parse(body).data)
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

async function loadSeatAvailability({
  cinemaId,
  movieId,
  date,
}: ShowtimeListParams) {
  const filters = toFilters({ cinemaId, movieId, date });
  try {
    const { data } = seatAvailabilityResponseSchema.parse(
      await apiGet('/movies/seat-availability?' + filters),
    );
    return new Map(data.map((row) => [row.showtimeId, row.availability]));
  } catch {
    return new Map<string, SeatAvailability>();
  }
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

function toShowtime(
  row: ScheduleItem,
  availability?: SeatAvailability,
): ShowtimeWithMovie {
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
    soldOut: availability === 'sold-out',
    almostFull: availability === 'low',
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
  return (await loadOptions()).cinemas;
}

async function listDates(): Promise<string[]> {
  return (await loadOptions()).dates;
}

async function listMovies(): Promise<ShowtimeMovie[]> {
  return (await loadOptions()).movies;
}

async function list(params: ShowtimeListParams): Promise<ShowtimeWithMovie[]> {
  const [rows, availability] = await Promise.all([
    loadPages(toFilters(params)),
    loadSeatAvailability(params),
  ]);
  return rows
    .filter(
      (row) =>
        row.minPriceVnd !== null &&
        (!params.fromDate || toDateKey(row.startsAtIso) >= params.fromDate),
    )
    .map((row) => toShowtime(row, availability.get(row.id)));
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
