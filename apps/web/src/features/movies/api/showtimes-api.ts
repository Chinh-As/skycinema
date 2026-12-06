import { mockResponse } from '../../../lib/mock-response';
import { CINEMAS } from '../../../mocks/cinemas';
import { DEMO_TODAY } from '../../../mocks/demo-clock';
import { MOVIES } from '../../../mocks/movies';
import { SHOWTIMES } from '../../../mocks/showtimes';
import type { Cinema, ShowtimeWithMovie } from '../types';

export type ShowtimeListParams = {
  cinemaId?: string;
  movieId?: string;
  fromDate?: string;
};

function listCinemas(): Promise<Cinema[]> {
  return mockResponse(() => [...CINEMAS]);
}

function list({
  cinemaId,
  movieId,
  fromDate = DEMO_TODAY,
}: ShowtimeListParams): Promise<ShowtimeWithMovie[]> {
  return mockResponse(() => {
    const movies = new Map(MOVIES.map((movie) => [movie.id, movie]));
    return SHOWTIMES.filter(
      (showtime) =>
        (!cinemaId || showtime.cinemaId === cinemaId) &&
        (!movieId || showtime.movieId === movieId) &&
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
          },
        },
      ];
    });
  });
}

export const showtimesApi = { list, listCinemas };
