import type { Cinema, Showtime, ShowtimeWithMovie } from './types';

export type CinemaShowtimes<T extends Showtime = Showtime> = {
  cinema: Cinema;
  showtimes: T[];
};

export type MovieShowtimes = {
  movie: ShowtimeWithMovie['movie'];
  showtimes: ShowtimeWithMovie[];
};

export function groupByCinema<T extends Showtime>(
  showtimes: T[],
  cinemas: Cinema[],
): CinemaShowtimes<T>[] {
  return cinemas
    .map((cinema) => ({
      cinema,
      showtimes: showtimes.filter(
        (showtime) => showtime.cinemaId === cinema.id,
      ),
    }))
    .filter((group) => group.showtimes.length > 0);
}

export function groupByMovie(showtimes: ShowtimeWithMovie[]): MovieShowtimes[] {
  const groups = new Map<string, MovieShowtimes>();
  for (const showtime of showtimes) {
    const group = groups.get(showtime.movieId);
    if (group) group.showtimes.push(showtime);
    else
      groups.set(showtime.movieId, {
        movie: showtime.movie,
        showtimes: [showtime],
      });
  }
  return [...groups.values()];
}
