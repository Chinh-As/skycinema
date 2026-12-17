import type { Knex } from 'knex';
import { MAX_CINEMA_UNIT_PRICE } from '@skycinema/contracts';
import type {
  Cinema,
  CinemaRoom,
  CinemaRoomSeats,
  CinemaShowtimeLayout,
  CinemasListQuery,
  CreateCinema,
  CreateCinemaRoom,
  PhysicalSeat,
  UpdateCinema,
  UpdateCinemaRoom,
} from '@skycinema/contracts';

interface RoomRow {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  cinema_id: string;
}

type CinemaRow = Omit<RoomRow, 'cinema_id'> & { address: string };

interface SeatRow {
  id: string;
  room_id: string;
  code: string;
  row_label: string;
  column_number: number;
  seat_type: PhysicalSeat['type'];
}

interface ShowtimeLayoutRow {
  showtime_id: string;
  room_id: string;
  movie_id: string;
  movie_title: string;
  age_rating: string;
  format: string;
  duration_minutes: number;
  cinema_id: string;
  cinema_name: string;
  room_name: string;
  starts_at: Date;
}

interface PriceRuleRow {
  showtime_id: string;
  seat_type: PhysicalSeat['type'];
  price_vnd: number;
}

function commonDto(row: Omit<RoomRow, 'cinema_id'>) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function cinemaDto(row: CinemaRow): Cinema {
  return { ...commonDto(row), address: row.address };
}

function roomDto(row: RoomRow): CinemaRoom {
  return { ...commonDto(row), cinemaId: row.cinema_id };
}

function seatDto(row: SeatRow): PhysicalSeat {
  const location = {
    id: row.id,
    code: row.code,
    row: row.row_label,
    col: row.column_number,
  };
  return row.seat_type === 'couple'
    ? { ...location, type: 'couple', seatCount: 2, pairId: row.id }
    : { ...location, type: row.seat_type, seatCount: 1 };
}

function roomSeats(db: Knex, roomId: string) {
  return db<SeatRow>('seats')
    .where({ room_id: roomId })
    .orderByRaw('length(row_label), row_label, column_number');
}

function databaseFields({
  isActive,
  ...fields
}: UpdateCinema | UpdateCinemaRoom) {
  return isActive === undefined ? fields : { ...fields, is_active: isActive };
}

async function listPage<TRow extends RoomRow | CinemaRow, TDto>(
  query: Knex.QueryBuilder<TRow, TRow[]>,
  { page, pageSize }: CinemasListQuery,
  toDto: (row: TRow) => TDto,
) {
  const [count] = await query
    .clone()
    .count<{ total: string | number }[]>({ total: '*' });
  query
    .orderBy('code')
    .offset((page - 1) * pageSize)
    .limit(pageSize);
  const rows = (await query) as TRow[];
  return {
    data: rows.map(toDto),
    pagination: { page, pageSize, total: Number(count.total) },
  };
}

const readSnapshot = {
  isolationLevel: 'repeatable read',
  readOnly: true,
} as const;

export class CinemaInUse extends Error {}

// Opening sales locks the same room and cinema FOR SHARE. Check after acquiring
// the exclusive lock so concurrent opening and deactivation cannot both commit.
async function checkDeactivation(trx: Knex, cinemaId: string, roomId?: string) {
  const target = roomId
    ? trx('rooms').where({ id: roomId, cinema_id: cinemaId })
    : trx('cinemas').where({ id: cinemaId });
  if (!(await target.forUpdate().first('id'))) return;
  const active = trx('showtimes as s')
    .join('rooms as r', 's.room_id', 'r.id')
    .where('r.cinema_id', cinemaId)
    .whereIn('s.status', ['on_sale', 'started']);
  if (roomId) active.where('s.room_id', roomId);
  if (await active.first('s.id')) throw new CinemaInUse();
}

export function createCinemasRepository(db: Knex) {
  const cinema = (database: Knex, cinemaId: string) =>
    database<CinemaRow>('cinemas').where({ id: cinemaId });
  const rooms = (database: Knex, cinemaId: string) =>
    database<RoomRow>('rooms').where({ cinema_id: cinemaId });

  return {
    listCinemas(query: CinemasListQuery, ids?: string[]) {
      return db.transaction((trx) => {
        const rows = trx<CinemaRow>('cinemas');
        if (ids) rows.whereIn('id', ids);
        return listPage(rows, query, cinemaDto);
      }, readSnapshot);
    },
    async getCinema(cinemaId: string) {
      const row = await cinema(db, cinemaId).first();
      return row && cinemaDto(row);
    },
    async createCinema(input: CreateCinema) {
      const [row] = await db<CinemaRow>('cinemas')
        .insert(databaseFields(input))
        .returning('*');
      return cinemaDto(row);
    },
    async updateCinema(cinemaId: string, input: UpdateCinema) {
      return db.transaction(async (trx) => {
        if (input.isActive === false) await checkDeactivation(trx, cinemaId);
        const [row] = await cinema(trx, cinemaId)
          .update({ ...databaseFields(input), updated_at: db.fn.now() })
          .returning('*');
        return row && cinemaDto(row);
      });
    },
    listRooms(cinemaId: string, query: CinemasListQuery) {
      return db.transaction(async (trx) => {
        if (!(await cinema(trx, cinemaId).first('id'))) return undefined;
        return listPage(rooms(trx, cinemaId), query, roomDto);
      }, readSnapshot);
    },
    async getRoom(cinemaId: string, roomId: string) {
      const row = await rooms(db, cinemaId).where({ id: roomId }).first();
      return row && roomDto(row);
    },
    async createRoom(cinemaId: string, input: CreateCinemaRoom) {
      return db.transaction(async (trx) => {
        if (!(await cinema(trx, cinemaId).first('id').forKeyShare()))
          return undefined;
        const [row] = await trx<RoomRow>('rooms')
          .insert({ ...databaseFields(input), cinema_id: cinemaId })
          .returning('*');
        return roomDto(row);
      });
    },
    async updateRoom(
      cinemaId: string,
      roomId: string,
      input: UpdateCinemaRoom,
    ) {
      return db.transaction(async (trx) => {
        if (input.isActive === false)
          await checkDeactivation(trx, cinemaId, roomId);
        const [row] = await rooms(trx, cinemaId)
          .where({ id: roomId })
          .update({ ...databaseFields(input), updated_at: db.fn.now() })
          .returning('*');
        return row && roomDto(row);
      });
    },
    getRoomSeats(
      cinemaId: string,
      roomId: string,
    ): Promise<CinemaRoomSeats | undefined> {
      return db.transaction(async (trx) => {
        if (!(await rooms(trx, cinemaId).where({ id: roomId }).first('id')))
          return undefined;
        const rows = await roomSeats(trx, roomId);
        const seats = rows.map(seatDto);
        return {
          cinemaId,
          roomId,
          capacity: seats.reduce((sum, seat) => sum + seat.seatCount, 0),
          rows: [...new Set(seats.map((seat) => seat.row))],
          seats,
        };
      }, readSnapshot);
    },
    getShowtimeSeatLayout(
      showtimeId: string,
    ): Promise<CinemaShowtimeLayout | undefined> {
      return db.transaction(async (trx) => {
        const showtime = await trx<ShowtimeLayoutRow>('showtimes as s')
          .join('rooms as r', 's.room_id', 'r.id')
          .join('cinemas as c', 'r.cinema_id', 'c.id')
          .join('movies as m', 's.movie_id', 'm.id')
          .where({
            's.id': showtimeId,
            's.status': 'on_sale',
            'r.is_active': true,
            'c.is_active': true,
            'm.status': 'active',
          })
          .where('s.starts_at', '>', trx.fn.now())
          .first({
            showtime_id: 's.id',
            room_id: 'r.id',
            movie_id: 'm.id',
            movie_title: 'm.title',
            age_rating: 'm.age_rating',
            format: 's.format',
            duration_minutes: 'm.duration_minutes',
            cinema_id: 'c.id',
            cinema_name: 'c.name',
            room_name: 'r.name',
            starts_at: 's.starts_at',
          });
        if (!showtime) return undefined;

        const physicalSeats = await roomSeats(trx, showtime.room_id);
        const prices = await trx<PriceRuleRow>('price_rules')
          .where({ showtime_id: showtimeId })
          .select('seat_type', 'price_vnd');
        const priceByType = new Map(
          prices.map(({ seat_type, price_vnd }) => [seat_type, price_vnd]),
        );
        const seats: CinemaShowtimeLayout['seats'] = [];
        for (const seat of physicalSeats) {
          const priceVnd = priceByType.get(seat.seat_type);
          if (
            priceVnd === undefined ||
            priceVnd < 1 ||
            priceVnd > MAX_CINEMA_UNIT_PRICE
          )
            return undefined;
          seats.push({ ...seatDto(seat), priceVnd });
        }
        if (seats.length === 0) return undefined;

        return {
          showtimeId: showtime.showtime_id,
          movieId: showtime.movie_id,
          movieTitle: showtime.movie_title,
          ageRating: showtime.age_rating,
          formatLabel: showtime.format,
          durationMinutes: showtime.duration_minutes,
          cinemaId: showtime.cinema_id,
          cinemaName: showtime.cinema_name,
          roomName: showtime.room_name,
          startsAtIso: showtime.starts_at.toISOString(),
          rows: [...new Set(seats.map((seat) => seat.row))],
          seats,
        };
      }, readSnapshot);
    },
  };
}
