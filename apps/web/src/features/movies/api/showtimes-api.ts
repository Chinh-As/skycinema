import { scheduleListSchema, type ScheduleItem } from '@skycinema/contracts';
import { apiGet } from '@/lib/api';
import { formatTime, toDateKey } from '@/lib/format';
import { allOptions } from '../../cinemas/api/scheduling-api';
import { MOVIES } from '../../../mocks/movies';
import { timeSlotOfHour, type TimeSlot } from '../movie-filters';
import type { Cinema, ShowtimeFormat, ShowtimeWithMovie } from '../types';

export type ShowtimeListParams = {
  cinemaId?: string | null;
  movieId?: string;
  date?: string | null;
  format?: ShowtimeFormat | null;
  timeSlot?: TimeSlot | null;
  fromDate?: string;
};

// The existing movie detail routes still use the IDs from the matching 003 seed.
function detailId(id: string) {
  const seed = /^00000000-0000-4000-8000-0000000003(\d\d)$/.exec(id);
  const alias = seed && 'demo-movie-' + seed[1];
  return MOVIES.find((movie) => movie.id === alias)?.id ?? id;
}
let pending: Promise<ScheduleItem[]> | undefined;
function load() {
  pending ??= allOptions(async (page) =>
    scheduleListSchema.parse(
      await apiGet('/showtimes?pageSize=100&page=' + page),
    ),
  ).finally(() => {
    pending = undefined;
  });
  return pending;
}
async function listCinemas(): Promise<Cinema[]> {
  const rows = await load();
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
  return [...new Set((await load()).map((row) => toDateKey(row.startsAtIso)))];
}
async function list({
  cinemaId,
  movieId,
  date,
  format,
  timeSlot,
  fromDate,
}: ShowtimeListParams): Promise<ShowtimeWithMovie[]> {
  const result: ShowtimeWithMovie[] = [];
  for (const row of await load()) {
    const day = toDateKey(row.startsAtIso);
    const id = detailId(row.movieId);
    if (
      row.minPriceVnd === null ||
      (movieId && movieId !== id && movieId !== row.movieId) ||
      (cinemaId && cinemaId !== row.cinemaId) ||
      (date && date !== day) ||
      (fromDate && day < fromDate) ||
      (format && format !== row.format) ||
      (timeSlot &&
        timeSlotOfHour(Number(formatTime(row.startsAtIso).slice(0, 2))) !==
          timeSlot)
    )
      continue;
    result.push({
      id: row.id,
      cinemaId: row.cinemaId,
      movieId: id,
      roomName: row.roomName,
      format: row.format,
      startsAt: row.startsAtIso,
      priceFrom: row.minPriceVnd,
      soldOut: false,
      onlineBookingClosed: row.onlineBookingClosed,
      movie: {
        id,
        title: row.movieTitle,
        ageRating: row.ageRating,
        durationMinutes: row.durationMinutes,
        posterUrl:
          row.posterUrl ?? MOVIES.find((m) => m.id === id)?.posterUrl ?? null,
      },
    });
  }
  return result;
}
export const showtimesApi = { list, listCinemas, listDates };
