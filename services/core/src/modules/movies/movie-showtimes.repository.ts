import type { Knex } from 'knex';
import {
  LOW_SEATS_RATIO,
  type SeatAvailability,
  type SeatAvailabilityQuery,
  type ShowtimeOptionsDto,
} from '@skycinema/contracts';
import { VN_TIME_ZONE } from './movies.helpers';
import { openShowtimes } from './movies.repository';

const PLACES = `CASE seat.seat_type WHEN 'couple' THEN 2 ELSE 1 END`;

function listedShowtimes(
  db: Knex,
  { cinemaId, movieId, date }: SeatAvailabilityQuery = {},
) {
  const showtimes = openShowtimes(db, { cinemaId, date }, 0)
    .join('movies as m', 'm.id', 's.movie_id')
    .where('m.status', 'active');
  if (movieId) showtimes.andWhere('s.movie_id', movieId);
  return showtimes;
}

function takenSeats(db: Knex) {
  const listed = db('listed').select(db.raw('id::text'));
  const booked = db('booking_seats as bs')
    .join('bookings as b', 'b.id', 'bs.booking_id')
    .where('bs.is_active', true)
    .whereIn('bs.showtime_id', listed)
    .whereRaw(
      `(b.status = 'confirmed' OR (b.status = 'pending_payment' AND b.hold_expires_at > now()))`,
    )
    .select(
      'bs.showtime_id',
      'bs.seat_id',
      db.raw(`b.status = 'confirmed' AS sold`),
    );
  const held = db('seat_hold_items as item')
    .join('seat_holds as hold', 'hold.id', 'item.hold_id')
    .where({ 'item.is_active': true, 'hold.status': 'active' })
    .whereRaw('hold.expires_at > now()')
    .whereIn('hold.showtime_id', listed)
    .select('hold.showtime_id', 'item.seat_id', db.raw('false AS sold'));
  return db
    .from(booked.unionAll(held).as('seats_taken'))
    .groupBy('showtime_id', 'seat_id')
    .select('showtime_id', 'seat_id', db.raw('bool_or(sold) AS sold'));
}

export function createMovieShowtimesRepository(db: Knex) {
  return {
    async options(): Promise<{ data: ShowtimeOptionsDto }> {
      const rows = await listedShowtimes(db)
        .distinct(
          's.movie_id',
          'm.title',
          'r.cinema_id',
          'c.name as cinema_name',
          db.raw(
            `to_char(s.starts_at AT TIME ZONE '${VN_TIME_ZONE}', 'YYYY-MM-DD') AS date`,
          ),
        )
        .orderBy('date')
        .select<
          {
            movie_id: string;
            title: string;
            cinema_id: string;
            cinema_name: string;
            date: string;
          }[]
        >();
      const dates = new Set<string>();
      const cinemas = new Map<string, string>();
      const movies = new Map<string, { title: string; dates: Set<string> }>();
      for (const row of rows) {
        dates.add(row.date);
        cinemas.set(row.cinema_id, row.cinema_name);
        const movie = movies.get(row.movie_id);
        if (movie) movie.dates.add(row.date);
        else {
          movies.set(row.movie_id, {
            title: row.title,
            dates: new Set([row.date]),
          });
        }
      }
      return {
        data: {
          dates: [...dates],
          cinemas: [...cinemas]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
          movies: [...movies]
            .map(([id, movie]) => ({
              id,
              title: movie.title,
              dates: [...movie.dates],
            }))
            .sort((a, b) => a.title.localeCompare(b.title, 'vi')),
        },
      };
    },

    async seatAvailability(filters: SeatAvailabilityQuery): Promise<{
      data: { showtimeId: string; availability: SeatAvailability }[];
    }> {
      const rows = await db
        .with(
          'listed',
          listedShowtimes(db, filters).select('s.id', 's.room_id'),
        )
        .with('taken', takenSeats(db))
        .from('listed')
        .joinRaw(
          'JOIN seats seat ON seat.room_id = listed.room_id AND seat.is_available',
        )
        .joinRaw(
          'LEFT JOIN taken ON taken.showtime_id = listed.id::text AND taken.seat_id = seat.id::text',
        )
        .groupBy('listed.id')
        .havingRaw(
          `coalesce(sum(${PLACES}) FILTER (WHERE taken.seat_id IS NULL), 0) <= ceil(sum(${PLACES}) * ?::numeric)`,
          [LOW_SEATS_RATIO],
        )
        .orderBy('listed.id')
        .select<{ id: string; sold_out: boolean }[]>(
          'listed.id',
          db.raw('bool_and(coalesce(taken.sold, false)) AS sold_out'),
        );
      return {
        data: rows.map((row) => ({
          showtimeId: row.id,
          availability: row.sold_out ? 'sold-out' : 'low',
        })),
      };
    },
  };
}
