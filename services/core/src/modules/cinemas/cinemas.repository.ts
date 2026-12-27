import type { SeatEventBus } from '../bookings/seat-stream';
import type { Knex } from 'knex';
import { screeningDuration } from './screening-duration';
import {
  MAX_CINEMA_UNIT_PRICE,
  numberRoomSeats,
  type SaveRoomSeats,
} from '@skycinema/contracts';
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
  is_available: boolean;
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
  student_price_vnd: number | null;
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
    isAvailable: row.is_available,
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
    pagination: { page, pageSize, total: Number(count?.total ?? 0) },
  };
}

const readSnapshot = {
  isolationLevel: 'repeatable read',
  readOnly: true,
} as const;

export class CinemaInUse extends Error {}
export class LayoutConflict extends Error {
  constructor(
    readonly code: 'LAYOUT_LOCKED' | 'STALE_LAYOUT',
    message: string,
  ) {
    super(message);
  }
}

async function protectOccupiedSeats(
  trx: Knex,
  roomId: string,
  seatIds: string[],
) {
  if (!seatIds.length) return;
  // One snapshot covers conversion from an active hold to a pending booking.
  const occupied = await trx('seat_hold_items as i')
    .join('seat_holds as h', 'h.id', 'i.hold_id')
    .joinRaw('join showtimes s on s.id::text = h.showtime_id')
    .where({ 's.room_id': roomId, 'h.status': 'active', 'i.is_active': true })
    .where('h.expires_at', '>', trx.fn.now())
    .whereIn('i.seat_id', seatIds)
    .select('i.seat_code')
    .unionAll(
      trx('booking_seats as b')
        .join('bookings as o', 'o.id', 'b.booking_id')
        .joinRaw('join showtimes s on s.id::text = o.showtime_id')
        .where({ 's.room_id': roomId, 'b.is_active': true })
        .whereNotIn('s.status', ['completed', 'cancelled'])
        .whereIn('b.seat_id', seatIds)
        .where(function () {
          this.where('o.status', 'confirmed').orWhere(function () {
            this.where('o.status', 'pending_payment').where(
              'o.hold_expires_at',
              '>',
              trx.fn.now(),
            );
          });
        })
        .select('b.seat_code'),
    )
    .limit(1);
  if (occupied.length)
    throw new LayoutConflict(
      'LAYOUT_LOCKED',
      'Ghế ' +
        occupied[0].seat_code +
        ' đang được giữ hoặc đã bán. Hãy giữ nguyên vị trí, mã, loại và trạng thái ghế.',
    );
}
async function roomLayout(
  trx: Knex,
  cinemaId: string,
  roomId: string,
  editing = false,
): Promise<CinemaRoomSeats | undefined> {
  const q = trx('rooms').where({ id: roomId, cinema_id: cinemaId });
  // Same row as the FOR SHARE lock acquired when opening ticket sales.
  if (editing) q.forUpdate();
  const room = await q.first('layout_version');
  if (!room) return undefined;
  const locked = await trx('showtimes as s')
    .where('s.room_id', roomId)
    .andWhere(function () {
      this.whereIn('s.status', ['on_sale', 'started']).orWhereExists(
        trx('bookings as b')
          .select('b.id')
          .whereRaw('b.showtime_id = s.id::text')
          .where(function () {
            this.where('b.status', 'pending_payment').orWhere(function () {
              this.where('b.status', 'confirmed').whereNot(
                's.status',
                'completed',
              );
            });
          }),
      );
    })
    .first('s.id');
  // A historical admission protects seat identity, but need not freeze availability.
  const historical =
    !locked &&
    (await trx('showtimes as s')
      .joinRaw('join bookings as b on b.showtime_id = s.id::text')
      .where({
        's.room_id': roomId,
        's.status': 'completed',
        'b.status': 'confirmed',
      })
      .first('s.id'));
  const seats = (await roomSeats(trx, roomId)).map(seatDto);
  return {
    cinemaId,
    roomId,
    locked: !!locked,
    maintenanceOnly: !!historical,
    version: room.layout_version,
    seats,
    capacity: seats.reduce((sum, seat) => sum + seat.seatCount, 0),
    sellableCapacity: seats.reduce(
      (sum, seat) => sum + (seat.isAvailable ? seat.seatCount : 0),
      0,
    ),
    rows: [...new Set(seats.map((s) => s.row))],
  };
}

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

export function createCinemasRepository(db: Knex, seatEventBus?: SeatEventBus) {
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
      if (!row) throw new Error('Insert cinema returned no row');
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
        if (!row) throw new Error('Insert room returned no row');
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
      return db.transaction(
        (trx) => roomLayout(trx, cinemaId, roomId),
        readSnapshot,
      );
    },
    async saveRoomSeats(
      cinemaId: string,
      roomId: string,
      input: SaveRoomSeats,
    ) {
      let affected: { id: string }[] = [];
      const layout = await db.transaction(async (trx) => {
        const current = await roomLayout(trx, cinemaId, roomId, true);
        if (!current) return undefined;
        if (current.locked && !input.confirmPublishedChanges)
          throw new LayoutConflict(
            'LAYOUT_LOCKED',
            'Phòng có suất đang mở bán, đang chiếu hoặc đã có đặt chỗ. Không thể sửa sơ đồ.',
          );
        if (current.version !== input.version)
          throw new LayoutConflict(
            'STALE_LAYOUT',
            'Sơ đồ đã thay đổi. Hãy tải lại trước khi chỉnh sửa.',
          );
        const removed = new Map(
          current.seats.map((s) => [s.row + ':' + s.col, s]),
        );
        const additions = [];
        const availabilityChanges = new Map<boolean, string[]>();
        for (const seat of numberRoomSeats(input.seats)) {
          const key = seat.row + ':' + seat.col;
          const prior = removed.get(key);
          // Older editors omit isAvailable. Keep the flag at the same physical position.
          const available = seat.isAvailable ?? prior?.isAvailable ?? true;
          if (
            prior &&
            ((current.maintenanceOnly && !input.confirmPublishedChanges) ||
              prior.code === seat.code) &&
            prior.type === seat.type
          ) {
            removed.delete(key);
            if (available !== prior.isAvailable) {
              const ids = availabilityChanges.get(available) ?? [];
              ids.push(prior.id);
              availabilityChanges.set(available, ids);
            }
          } else
            additions.push({
              room_id: roomId,
              row_label: seat.row,
              column_number: seat.col,
              code: seat.code,
              seat_type: seat.type,
              is_available: available,
            });
        }
        if (
          current.maintenanceOnly &&
          !input.confirmPublishedChanges &&
          (removed.size || additions.length)
        )
          throw new LayoutConflict(
            'LAYOUT_LOCKED',
            'Phòng có vé lịch sử. Chỉ được thay đổi trạng thái bảo trì.',
          );
        if (current.locked)
          await protectOccupiedSeats(trx, roomId, [
            ...Array.from(removed.values(), (s) => s.id),
            ...(availabilityChanges.get(false) ?? []),
          ]);
        // Only replace changed positions. Keep UUIDs for unaffected seats.
        if (removed.size)
          await trx('seats')
            .where({ room_id: roomId })
            .whereIn(
              'id',
              [...removed.values()].map((s) => s.id),
            )
            .del();
        if (additions.length) await trx('seats').insert(additions);
        for (const [available, ids] of availabilityChanges) {
          await trx('seats')
            .where({ room_id: roomId })
            .whereIn('id', ids)
            .update({ is_available: available, updated_at: trx.fn.now() });
        }
        if (removed.size || additions.length || availabilityChanges.size) {
          if (current.locked) {
            const future = trx('showtimes')
              .where({ room_id: roomId, status: 'on_sale' })
              .where('starts_at', '>', trx.fn.now());
            if (await future.clone().first('id')) {
              const next = await roomLayout(trx, cinemaId, roomId);
              if (!next?.sellableCapacity)
                throw new LayoutConflict(
                  'LAYOUT_LOCKED',
                  'Phòng đang bán vé cần ít nhất một ghế khả dụng.',
                );
              const missing = await future
                .clone()
                .whereExists(
                  trx('seats as s')
                    .where('s.room_id', roomId)
                    .whereNotExists(
                      trx('price_rules as p').whereRaw(
                        'p.showtime_id = showtimes.id AND p.seat_type=s.seat_type AND p.price_vnd>0',
                      ),
                    ),
                )
                .first('id');
              if (missing)
                throw new LayoutConflict(
                  'LAYOUT_LOCKED',
                  'Suất đang bán chưa có giá cho loại ghế mới.',
                );
              affected = await future
                .update({ adjusted_capacity: next.sellableCapacity })
                .returning('id');
            }
          }
          await trx('rooms')
            .where({ id: roomId })
            .update({
              layout_version: input.version + 1,
              updated_at: trx.fn.now(),
            });
        }
        return roomLayout(trx, cinemaId, roomId);
      });
      // Publish after commit. An empty delta invalidates the entire layout,
      // including removed seats, without exceeding PostgreSQL NOTIFY limits.
      if (seatEventBus && affected.length) {
        const serverNowIso = new Date().toISOString();
        await Promise.allSettled(
          affected.map(({ id }) =>
            seatEventBus.publish({
              showtimeId: id,
              serverNowIso,
              changedSeats: [],
            }),
          ),
        );
      }
      return layout;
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
            duration_minutes: screeningDuration(trx),
            cinema_id: 'c.id',
            cinema_name: 'c.name',
            room_name: 'r.name',
            starts_at: 's.starts_at',
          });
        if (!showtime) return undefined;

        const physicalSeats = await roomSeats(trx, showtime.room_id);
        const prices = await trx<PriceRuleRow>('price_rules')
          .where({ showtime_id: showtimeId })
          .select('seat_type', 'price_vnd', 'student_price_vnd');
        const priceByType = new Map(prices.map((p) => [p.seat_type, p]));
        const seats: CinemaShowtimeLayout['seats'] = [];
        for (const seat of physicalSeats) {
          const rate = priceByType.get(seat.seat_type);
          const priceVnd = rate?.price_vnd;
          if (
            priceVnd === undefined ||
            priceVnd < 1 ||
            priceVnd > MAX_CINEMA_UNIT_PRICE
          )
            return undefined;
          seats.push({
            ...seatDto(seat),
            priceVnd,
            studentPriceVnd: rate?.student_price_vnd ?? undefined,
          });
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
