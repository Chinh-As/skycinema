import { mockResponse } from '../../../lib/mock-response';
import { CINEMAS } from '../../../mocks/cinemas';
import { DEMO_TODAY, demoDates } from '../../../mocks/demo-clock';
import { MOVIES } from '../../../mocks/movies';
import { SHOWTIMES } from '../../../mocks/showtimes';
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

function listCinemas(): Promise<Cinema[]> {
  return mockResponse(() => [...CINEMAS]);
}

function listDates(): Promise<string[]> {
  return mockResponse(() => demoDates(), 0);
}

function list({
  cinemaId,
  movieId,
  date,
  format,
  timeSlot,
  fromDate = DEMO_TODAY,
}: ShowtimeListParams): Promise<ShowtimeWithMovie[]> {
  return mockResponse(() => {
    const movies = new Map(MOVIES.map((movie) => [movie.id, movie]));
    return SHOWTIMES.filter(
      (showtime) =>
        (!cinemaId || showtime.cinemaId === cinemaId) &&
        (!movieId || showtime.movieId === movieId) &&
        (!date || showtime.startsAt.slice(0, 10) === date) &&
        (!format || showtime.format === format) &&
        (!timeSlot ||
          timeSlotOfHour(Number(showtime.startsAt.slice(11, 13))) ===
            timeSlot) &&
        showtime.startsAt.slice(0, 10) >= fromDate,
    ).flatMap((showtime) => {
      const movie = movies.get(showtime.movieId);
      if (!movie || movie.status !== 'active') return [];
      return [
        {
          ...showtime,
          movie: {
            id: movie.id,
            title: movie.title,
            ageRating: movie.ageRating,
            durationMinutes: movie.durationMinutes,
            posterUrl: movie.posterUrl,
          },
        },
      ];
    });
  });
}

export const showtimesApi = { list, listCinemas, listDates };
