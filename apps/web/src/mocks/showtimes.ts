import type { Showtime, ShowtimeFormat } from '../features/movies/types';
import { CINEMAS } from './cinemas';
import { DEMO_TODAY, demoDates } from './demo-clock';
import { MOVIES } from './movies';

const FIXED: Omit<Showtime, 'id'>[] = [
  ['demo-movie-01', 'demo-cinema-01', 'Phòng 01', '2D', '10:15', 85000, false],
  ['demo-movie-01', 'demo-cinema-01', 'Phòng 02', '2D', '15:30', 95000, false],
  ['demo-movie-01', 'demo-cinema-01', 'Phòng 02', '2D', '19:30', 95000, true],
  ['demo-movie-01', 'demo-cinema-02', 'Phòng 03', '2D', '14:00', 85000, false],
  ['demo-movie-01', 'demo-cinema-02', 'Phòng 01', '2D', '20:15', 95000, false],
  [
    'demo-movie-03',
    'demo-cinema-01',
    'Phòng 03',
    'IMAX',
    '11:00',
    95000,
    false,
  ],
  [
    'demo-movie-03',
    'demo-cinema-01',
    'Phòng 01',
    'IMAX',
    '16:45',
    105000,
    false,
  ],
  [
    'demo-movie-03',
    'demo-cinema-02',
    'Phòng 02',
    'IMAX',
    '18:45',
    105000,
    false,
  ],
].map(([movieId, cinemaId, roomName, format, time, priceFrom, soldOut]) => ({
  movieId: movieId as string,
  cinemaId: cinemaId as string,
  roomName: roomName as string,
  format: format as ShowtimeFormat,
  startsAt: `${DEMO_TODAY}T${time}:00+07:00`,
  priceFrom: priceFrom as number,
  soldOut: soldOut as boolean,
}));

const FORMAT_POOL: Record<string, ShowtimeFormat[]> = {
  'demo-movie-03': ['IMAX'],
  'demo-movie-04': ['3D', '2D'],
  'demo-movie-02': ['2D', 'IMAX'],
};

const SLOTS = ['09:30', '11:45', '14:10', '16:20', '18:40', '20:50', '22:45'];

function priceFor(format: ShowtimeFormat, time: string) {
  const base = format === 'IMAX' ? 105000 : format === '3D' ? 100000 : 85000;
  return Number(time.slice(0, 2)) >= 17 ? base + 10000 : base;
}

function generate(): Omit<Showtime, 'id'>[] {
  const nowShowing = MOVIES.filter(
    (movie) => movie.status === 'active' && movie.releaseDate <= DEMO_TODAY,
  );
  const result: Omit<Showtime, 'id'>[] = [];
  demoDates().forEach((date, dayIndex) => {
    nowShowing.forEach((movie, movieIndex) => {
      CINEMAS.forEach((cinema, cinemaIndex) => {
        const isFixedDay =
          date === DEMO_TODAY &&
          FIXED.some((item) => item.movieId === movie.id);
        if (isFixedDay) return;
        const count = 1 + ((movieIndex + dayIndex + cinemaIndex) % 3);
        const pool = FORMAT_POOL[movie.id] ?? ['2D'];
        for (let slot = 0; slot < count; slot += 1) {
          const time =
            SLOTS[
              (movieIndex * 2 + dayIndex + cinemaIndex * 3 + slot * 2) %
                SLOTS.length
            ];
          const format = pool[(slot + dayIndex) % pool.length];
          result.push({
            movieId: movie.id,
            cinemaId: cinema.id,
            roomName: `Phòng ${String(((movieIndex + slot) % 4) + 1).padStart(2, '0')}`,
            format,
            startsAt: `${date}T${time}:00+07:00`,
            priceFrom: priceFor(format, time),
            soldOut: (movieIndex + dayIndex + slot) % 11 === 5,
          });
        }
      });
    });
  });
  return result;
}

export const SHOWTIMES: Showtime[] = [...FIXED, ...generate()]
  .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  .map((showtime, index) => ({
    ...showtime,
    id: `demo-showtime-${String(index + 1).padStart(3, '0')}`,
  }));
