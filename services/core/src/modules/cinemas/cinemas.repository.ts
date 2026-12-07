import type { Knex } from 'knex';
import type {
  Cinema,
  CinemaRoom,
  CinemaRoomSeats,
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

export function createCinemasRepository(db: Knex) {
  const cinema = (database: Knex, cinemaId: string) =>
    database<CinemaRow>('cinemas').where({ id: cinemaId });
  const rooms = (database: Knex, cinemaId: string) =>
    database<RoomRow>('rooms').where({ cinema_id: cinemaId });

  return {
    listCinemas(query: CinemasListQuery) {
      return db.transaction(
        (trx) => listPage(trx<CinemaRow>('cinemas'), query, cinemaDto),
        readSnapshot,
      );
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
      const [row] = await cinema(db, cinemaId)
        .update({ ...databaseFields(input), updated_at: db.fn.now() })
        .returning('*');
      return row && cinemaDto(row);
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
      const [row] = await rooms(db, cinemaId)
        .where({ id: roomId })
        .update({ ...databaseFields(input), updated_at: db.fn.now() })
        .returning('*');
      return row && roomDto(row);
    },
    getRoomSeats(
      cinemaId: string,
      roomId: string,
    ): Promise<CinemaRoomSeats | undefined> {
      return db.transaction(async (trx) => {
        if (!(await rooms(trx, cinemaId).where({ id: roomId }).first('id')))
          return undefined;
        const rows = await trx<SeatRow>('seats')
          .where({ room_id: roomId })
          .orderByRaw('length(row_label), row_label, column_number');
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
  };
}
