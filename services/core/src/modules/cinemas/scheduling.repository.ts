import { readDefaultPrices, physicalRates } from './default-prices';
import type { Knex } from 'knex';
import { screeningDuration } from './screening-duration';
import { ONLINE_SALES_CUTOFF_MS } from '../bookings/bookings.repository';
import {
  scheduleItemSchema,
  MAX_CINEMA_UNIT_PRICE,
  type CinemasListQuery,
  type ScheduleQuery,
  type ScheduleItem,
  type ShowtimeInput,
  type ShowtimePatch,
  type PriceSheet,
} from '@skycinema/contracts';

export class ScheduleError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409,
  ) {
    super(message);
  }
}
export function found<T>(value: T | undefined): NonNullable<T> {
  if (!value)
    throw new ScheduleError(
      'NOT_FOUND',
      'Không tìm thấy dữ liệu trong phạm vi được phép',
      404,
    );
  return value;
}

export async function paginate(
  query: Knex.QueryBuilder,
  { page, pageSize }: CinemasListQuery,
) {
  const count = await query
    .clone()
    .clearSelect()
    .clearOrder()
    .count({ total: '*' })
    .first();
  const data = await query.offset((page - 1) * pageSize).limit(pageSize);
  return { data, pagination: { page, pageSize, total: Number(count.total) } };
}

// One row per screening. Only seat types present in the auditorium contribute to the minimum.
function screenings(db: Knex) {
  return db('showtimes as s')
    .join('movies as m', 'm.id', 's.movie_id')
    .join('rooms as r', 'r.id', 's.room_id')
    .join('cinemas as c', 'c.id', 'r.cinema_id')
    .joinRaw(
      `cross join lateral (
    select min(least(p.price_vnd,p.student_price_vnd)) filter (where types.sellable) as lowest,
           bool_or(types.sellable) and bool_and(coalesce(p.price_vnd between 1 and ?,false)) as complete
    from (select seat_type, bool_or(is_available) as sellable
          from seats where room_id=s.room_id group by seat_type) types
    left join price_rules p on p.showtime_id=s.id and p.seat_type=types.seat_type
 ) ticket`,
      [MAX_CINEMA_UNIT_PRICE],
    )
    .select({
      id: 's.id',
      movieId: 'm.id',
      movieTitle: 'm.title',
      ageRating: 'm.age_rating',
      durationMinutes: screeningDuration(db),
      posterUrl: 'm.poster_url',
      roomId: 'r.id',
      roomName: 'r.name',
      cinemaId: 'c.id',
      cinemaName: 'c.name',
      format: 's.format',
      status: 's.status',
      cancellationReason: 's.cancellation_reason',
      capacityAtSale: db.raw(
        'coalesce(s.adjusted_capacity,s.capacity_at_sale)',
      ),
      startsAtIso: 's.starts_at',
      endsAtIso: 's.ends_at',
      minPriceVnd: 'ticket.lowest',
    })
    .select(
      db.raw(
        `(s.status <> 'on_sale' or s.starts_at <= now() + ? * interval '1 millisecond') as "onlineBookingClosed",
 coalesce((select case when bool_or(p.student_price_vnd is not null)
then jsonb_build_object(
'adult',max(p.price_vnd) filter(where p.seat_type='standard'),
'adultCouple',max(p.price_vnd) filter(where p.seat_type='couple'),
'student',max(p.student_price_vnd) filter(where p.seat_type='standard'),
'studentCouple',max(p.student_price_vnd) filter(where p.seat_type='couple'))
else jsonb_object_agg(p.seat_type,p.price_vnd) end from price_rules p where p.showtime_id=s.id),'{}') as prices`,
        [ONLINE_SALES_CUTOFF_MS],
      ),
    );
}
function dto(
  row: Record<string, unknown> & { startsAtIso: Date; endsAtIso: Date },
) {
  return scheduleItemSchema.parse({
    ...row,
    startsAtIso: row.startsAtIso.toISOString(),
    endsAtIso: row.endsAtIso.toISOString(),
  });
}
export async function listScreenings(
  db: Knex,
  filters: ScheduleQuery,
  scope?: string[] | 'public',
) {
  const q = screenings(db);
  if (scope === 'public')
    q.where({
      's.status': 'on_sale',
      'c.is_active': true,
      'r.is_active': true,
      'm.status': 'active',
      'ticket.complete': true,
    }).where('s.starts_at', '>', db.fn.now());
  else if (scope) q.whereIn('c.id', scope);
  const { date, format, cinemaId, movieId, status, fromTime, toTime } = filters;
  if (cinemaId) q.where('c.id', cinemaId);
  if (movieId) q.where('m.id', movieId);
  if (format) q.where('s.format', format);
  if (status === 'overdue')
    q.whereIn('s.status', ['draft', 'on_sale', 'started']).where(
      's.ends_at',
      '<=',
      db.fn.now(),
    );
  else if (status) q.where('s.status', status);
  if (date) {
    const start = new Date(date + 'T00:00:00+07:00');
    q.where('s.starts_at', '>=', start).where(
      's.starts_at',
      '<',
      new Date(start.getTime() + 86400000),
    );
  }
  if (fromTime && toTime && fromTime >= toTime)
    throw new ScheduleError(
      'INVALID_RANGE',
      'Giờ kết thúc phải sau giờ bắt đầu',
      400,
    );
  if (fromTime)
    q.whereRaw(
      "(s.starts_at at time zone 'Asia/Ho_Chi_Minh')::time >= ?::time",
      [fromTime],
    );
  if (toTime)
    q.whereRaw(
      "(s.starts_at at time zone 'Asia/Ho_Chi_Minh')::time < ?::time",
      [toTime],
    );
  const page = await paginate(q.orderBy(['s.starts_at', 's.id']), filters);
  return { ...page, data: page.data.map(dto) };
}
export async function previewCancellation(
  db: Knex,
  id: string,
  cinemas?: string[],
) {
  const q = db('showtimes as s')
    .join('rooms as r', 's.room_id', 'r.id')
    .where('s.id', id);
  if (cinemas) q.whereIn('r.cinema_id', cinemas);
  // Keep ticket counts separate so multiple tickets never multiply the order total.
  const row = found(
    await q
      .select(
        db.raw(`(select count(*) from bookings b where b.showtime_id=s.id::text and b.status in ('confirmed','pending_payment')) as orders,
    (select count(*) from tickets t join bookings b on b.id=t.booking_id where b.showtime_id=s.id::text and b.status='confirmed' and t.status='used') as used,
    (select coalesce(sum(b.total_vnd),0) from bookings b where b.showtime_id=s.id::text and b.status='confirmed') as amount`),
      )
      .first<{ orders: string; used: string; amount: string }>(),
  );
  return {
    bookingCount: Number(row.orders),
    checkedInTickets: Number(row.used),
    refundAmountVnd: Number(row.amount),
  };
}
async function read(db: Knex, id: string) {
  return dto(found(await screenings(db).where('s.id', id).first()));
}
async function lockScreening(db: Knex, id: string, scope?: string[]) {
  const q = db('showtimes as s')
    .join('rooms as r', 'r.id', 's.room_id')
    .where('s.id', id);
  if (scope) q.whereIn('r.cinema_id', scope);
  const row = await q.forUpdate('s').first<{
    status: ScheduleItem['status'];
    movie_id: string;
    room_id: string;
    starts_at: Date;
    ends_at: Date;
    format: ScheduleItem['format'];
  }>('s.*');
  return found(row);
}
async function fields(
  db: Knex,
  input: ShowtimeInput,
  scope?: string[],
  opening = false,
) {
  const rooms = db('rooms as r')
    .join('cinemas as c', 'c.id', 'r.cinema_id')
    .where({ 'r.id': input.roomId, 'r.is_active': true, 'c.is_active': true });
  if (scope) rooms.whereIn('c.id', scope);
  // Serialize changes within a room before PostgreSQL checks the exclusion index.
  // Two simultaneous inserts holding only SHARE locks can deadlock in GiST.
  const room = found(
    await rooms.first<{ cinema_id: string }>('r.cinema_id').forNoKeyUpdate('r'),
  );
  const movie = found(
    await db('movies')
      .where({ id: input.movieId })
      .where(function () {
        this.where({ status: 'active' }).orWhere(function () {
          this.where({ status: 'draft' }).whereNotNull('tmdb_id');
        });
      })
      .first(
        'status',
        'duration_minutes',
        db.raw(
          "release_date <= (?::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS released",
          [input.startsAtIso],
        ),
      )
      .forShare(),
  );
  if (opening && movie.status !== 'active')
    throw new ScheduleError(
      'MOVIE_NOT_ACTIVE',
      'Cần kích hoạt phim trong quản lý phim trước khi mở bán.',
    );
  if (!movie.released)
    throw new ScheduleError(
      'BEFORE_RELEASE',
      'Ngày chiếu phải từ ngày khởi chiếu của phim trở đi.',
      400,
    );
  const start = new Date(input.startsAtIso);
  if (start.getTime() <= Date.now())
    throw new ScheduleError(
      'PAST_SHOWTIME',
      'Hãy chọn giờ chiếu trong tương lai',
      400,
    );
  return {
    cinemaId: room.cinema_id,
    screening: {
      movie_id: input.movieId,
      room_id: input.roomId,
      starts_at: start,
      ends_at: new Date(start.getTime() + movie.duration_minutes * 60000),
      format: input.format,
    },
  };
}
export function createScreening(
  db: Knex,
  input: ShowtimeInput,
  scope?: string[],
) {
  return db.transaction(async (trx) => {
    const { cinemaId, screening } = await fields(trx, input, scope);
    const [row] = await trx('showtimes').insert(screening).returning('id');
    const defaults = await readDefaultPrices(trx, cinemaId);
    if (defaults) await writePrices(trx, row.id, defaults);
    return read(trx, row.id);
  });
}
const transitions: Record<ScheduleItem['status'], ScheduleItem['status'][]> = {
  draft: ['on_sale', 'cancelled'],
  on_sale: ['started', 'completed'],
  started: ['completed'],
  completed: [],
  cancelled: [],
};
export function editScreening(
  db: Knex,
  id: string,
  input: ShowtimePatch,
  scope?: string[],
) {
  return db.transaction(async (trx) => {
    const old = await lockScreening(trx, id, scope);
    const current: ScheduleItem['status'] = old.status;
    const changes: Record<string, unknown> = { updated_at: trx.fn.now() };
    if ('status' in input) {
      if (!transitions[current].includes(input.status))
        throw new ScheduleError(
          'INVALID_TRANSITION',
          'Không thể chuyển sang trạng thái này',
        );
      if (input.status === 'on_sale') {
        // Validate the final layout only after concurrent edits have committed.
        await trx('rooms')
          .where({ id: old.room_id })
          .forNoKeyUpdate()
          .first('id');
        const valid = await screenings(trx)
          .where({ 's.id': id, 'ticket.complete': true })
          .first();
        if (!valid)
          throw new ScheduleError(
            'MISSING_PRICES',
            'Phòng cần có ghế khả dụng và đủ giá vé trước khi mở bán',
          );
        if (old.starts_at.getTime() <= Date.now() + ONLINE_SALES_CUTOFF_MS)
          throw new ScheduleError(
            'SALES_CLOSED',
            'Đã qua hạn mở bán trực tuyến',
          );
      }
      if (input.status === 'started') {
        // Serialize starts for different screenings as well as retries on this one.
        await trx('rooms')
          .where({ id: old.room_id })
          .forNoKeyUpdate()
          .first('id');
        const now = Date.now();
        if (now < old.starts_at.getTime())
          throw new ScheduleError('TOO_EARLY', 'Chưa đến giờ chiếu');
        if (now >= old.ends_at.getTime())
          throw new ScheduleError(
            'SHOWTIME_ENDED',
            'Đã qua giờ kết thúc suất chiếu',
          );
        const running = await trx('showtimes')
          .where({ room_id: old.room_id, status: 'started' })
          .first('id');
        if (running)
          throw new ScheduleError(
            'ROOM_IN_USE',
            'Hãy kết thúc suất đang chiếu trong phòng này trước.',
          );
      }
      // An operator can also confirm a missed start after the scheduled end.
      if (input.status === 'completed' && Date.now() < old.ends_at.getTime())
        throw new ScheduleError(
          'TOO_EARLY',
          'Chưa đến giờ kết thúc suất chiếu',
        );
      changes.status = input.status;
    } else if (current !== 'draft')
      throw new ScheduleError(
        'FROZEN',
        'Chỉ được sửa lịch khi còn là bản nháp',
      );
    if (
      current === 'draft' &&
      !('status' in input && input.status === 'cancelled')
    ) {
      const { cinemaId, screening } = await fields(
        trx,
        {
          movieId: old.movie_id,
          roomId: old.room_id,
          startsAtIso: old.starts_at.toISOString(),
          format: old.format,
          ...input,
        },
        scope,
        'status' in input && input.status === 'on_sale',
      );
      if (
        old.room_id !== screening.room_id &&
        !(await trx('rooms')
          .where({ id: old.room_id, cinema_id: cinemaId })
          .first('id'))
      )
        throw new ScheduleError(
          'CINEMA_MISMATCH',
          'Chỉ đổi phòng trong cùng cụm rạp.',
          400,
        );
      Object.assign(changes, screening);
    }
    await trx('showtimes').where({ id }).update(changes);
    return read(trx, id);
  });
}
export function savePrices(db: Knex, id: string, prices: PriceSheet) {
  return db.transaction(async (trx) => {
    const row = await lockScreening(trx, id);
    if (row.status !== 'draft')
      throw new ScheduleError('FROZEN', 'Chỉ được sửa giá trước khi mở bán');
    await writePrices(trx, id, prices);
    return read(trx, id);
  });
}
async function writePrices(trx: Knex, id: string, prices: PriceSheet) {
  const { student, student_couple, ...rates } = physicalRates(prices);
  await trx('price_rules')
    .insert(
      Object.entries(rates).map(([seat_type, price_vnd]) => ({
        showtime_id: id,
        seat_type,
        price_vnd,
        student_price_vnd: seat_type === 'couple' ? student_couple : student,
        updated_at: trx.fn.now(),
      })),
    )
    .onConflict(['showtime_id', 'seat_type'])
    .merge(['price_vnd', 'student_price_vnd', 'updated_at']);
}
export const comboColumns = {
  id: 'id',
  cinemaId: 'cinema_id',
  code: 'code',
  name: 'name',
  description: 'description',
  priceVnd: 'price_vnd',
  isActive: 'is_active',
};
