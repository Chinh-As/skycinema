import type { AuthenticatedUser } from '../auth/types';
import type { Knex } from 'knex';
import type {
  StaffBookingListItem,
  StaffBookingListQuery,
} from '@skycinema/contracts';
import type { AudienceTicketRecord } from './bookings.repository.types';
import { BookingsError } from './bookings.errors';
import { maskFullName } from './pii-masking';

const DEFAULT_STAFF_SHOWTIMES_LIMIT = 200;
const MAX_STAFF_SHOWTIMES_LIMIT = 500;

export async function listStaffBookings(
  database: Knex,
  auth: AuthenticatedUser,
  filters: StaffBookingListQuery,
): Promise<{
  bookings: StaffBookingListItem[];
  cinemas: Array<{ cinemaId: string; name: string }>;
}> {
  const cinemaQuery = database('cinemas')
    .select('id as cinemaId', 'name')
    .orderBy('name', 'asc');
  if (auth.role !== 'admin') {
    if (auth.cinemaIds.length === 0) {
      return { bookings: [], cinemas: [] };
    }
    cinemaQuery.whereIn('id', auth.cinemaIds);
  }

  const bookingQuery = database('bookings as b')
    .joinRaw('JOIN showtimes as s ON s.id::text = b.showtime_id')
    .join('rooms as r', 'r.id', 's.room_id')
    .join('cinemas as c', 'c.id', 'r.cinema_id')
    .join('movies as m', 'm.id', 's.movie_id')
    .select(
      'b.id as bookingId',
      'b.booking_code as bookingCode',
      'b.status',
      'b.showtime_id as showtimeId',
      'b.customer_name as customerName',
      'b.total_vnd as totalVnd',
      'b.refund_status as refundStatus',
      database.raw(
        '(select amount_vnd from core_refund_jobs where booking_id=b.id order by created_at desc limit 1) as "refundJobAmount"',
      ),
      's.starts_at as startsAt',
      'm.title as movieTitle',
      'c.id as cinemaId',
      'c.name as cinemaName',
      'r.name as roomName',
    )
    .orderBy('b.created_at', 'desc')
    .limit(200);
  if (auth.role !== 'admin') {
    bookingQuery.whereIn('c.id', auth.cinemaIds);
  }
  if (filters.cinemaId) {
    bookingQuery.andWhere('c.id', filters.cinemaId);
  }
  if (filters.status) {
    bookingQuery.andWhere('b.status', filters.status);
  }
  const search = filters.query?.trim();
  if (search) {
    const pattern = `%${search}%`;
    bookingQuery.andWhere((query) =>
      query
        .whereILike('b.booking_code', pattern)
        .orWhereILike('m.title', pattern),
    );
  }

  const [cinemaRows, rows] = await Promise.all([cinemaQuery, bookingQuery]);
  const bookingIds = rows.map((row) => String(row.bookingId));
  if (bookingIds.length === 0) {
    return {
      bookings: [],
      cinemas: cinemaRows.map((row) => ({
        cinemaId: String(row.cinemaId),
        name: String(row.name),
      })),
    };
  }

  const [seatRows, historyRows, checkInRows] = await Promise.all([
    database('booking_seats')
      .whereIn('booking_id', bookingIds)
      .orderBy('seat_code', 'asc')
      .select(
        'booking_id',
        'seat_code',
        'seat_type',
        'seat_count',
        'unit_price_vnd',
      ),
    database('booking_status_history')
      .whereIn('booking_id', bookingIds)
      .orderBy('created_at', 'asc')
      .select('booking_id', 'reason', 'created_at'),
    database('check_ins')
      .distinct('booking_id')
      .whereIn('booking_id', bookingIds)
      .select('booking_id'),
  ]);

  const seatsByBooking = new Map<string, StaffBookingListItem['seats']>();
  for (const row of seatRows) {
    const bookingId = String(row.booking_id);
    const seats = seatsByBooking.get(bookingId) ?? [];
    seats.push({
      code: String(row.seat_code),
      type: row.seat_type as StaffBookingListItem['seats'][number]['type'],
      priceVnd: Number(row.unit_price_vnd),
      seatCount: Number(row.seat_count) === 2 ? 2 : 1,
    });
    seatsByBooking.set(bookingId, seats);
  }

  const historyByBooking = new Map<
    string,
    StaffBookingListItem['statusHistory']
  >();
  for (const row of historyRows) {
    const bookingId = String(row.booking_id);
    const history = historyByBooking.get(bookingId) ?? [];
    history.push({
      label: String(row.reason),
      atIso: new Date(row.created_at as string | Date).toISOString(),
    });
    historyByBooking.set(bookingId, history);
  }
  const checkedInBookingIds = new Set(
    checkInRows.map((row) => String(row.booking_id)),
  );

  return {
    bookings: rows.map((row) => ({
      bookingId: String(row.bookingId),
      bookingCode: String(row.bookingCode),
      status: row.status as StaffBookingListItem['status'],
      showtimeId: String(row.showtimeId),
      movieTitle: String(row.movieTitle),
      cinemaId: String(row.cinemaId),
      cinemaName: String(row.cinemaName),
      roomName: String(row.roomName),
      startsAtIso: new Date(row.startsAt as string | Date).toISOString(),
      customerNameMasked: maskFullName(String(row.customerName)),
      seats: seatsByBooking.get(String(row.bookingId)) ?? [],
      totalVnd: Number(row.totalVnd),
      refundStatus:
        (row.refundStatus as StaffBookingListItem['refundStatus'] | null) ??
        'none',
      refundAmountVnd:
        row.refundStatus && row.refundStatus !== 'none'
          ? Number(row.refundJobAmount ?? row.totalVnd)
          : 0,
      checkInStatus: checkedInBookingIds.has(String(row.bookingId))
        ? 'checked_in'
        : 'not_checked_in',
      statusHistory: historyByBooking.get(String(row.bookingId)) ?? [],
    })),
    cinemas: cinemaRows.map((row) => ({
      cinemaId: String(row.cinemaId),
      name: String(row.name),
    })),
  };
}

export async function listStaffShowtimes(
  database: Knex,
  auth: AuthenticatedUser | null,
  limit = DEFAULT_STAFF_SHOWTIMES_LIMIT,
) {
  if (!auth || !['admin', 'manager', 'staff'].includes(auth.role)) {
    throw new BookingsError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền xem suất chiếu dành cho nhân viên.',
    );
  }
  const safeLimit = Math.max(
    1,
    Math.min(MAX_STAFF_SHOWTIMES_LIMIT, Math.trunc(limit)),
  );
  const query = database('showtimes as s')
    .join('rooms as r', 'r.id', 's.room_id')
    .join('cinemas as c', 'c.id', 'r.cinema_id')
    .join('movies as m', 'm.id', 's.movie_id')
    .whereIn('s.status', ['on_sale', 'started', 'completed'])
    .select(
      's.id as showtimeId',
      'c.id as cinemaId',
      'c.name as cinemaName',
      'r.name as roomName',
      'm.title as movieTitle',
      's.starts_at as startsAt',
    )
    .orderBy('s.starts_at', 'desc')
    .limit(safeLimit);
  if (auth.role !== 'admin') {
    if (auth.cinemaIds.length === 0) return [];
    query.whereIn('c.id', auth.cinemaIds);
  }
  const rows = await query;
  return rows.map((row) => ({
    showtimeId: String(row.showtimeId),
    cinemaId: String(row.cinemaId),
    cinemaName: String(row.cinemaName),
    roomName: String(row.roomName),
    movieTitle: String(row.movieTitle),
    startsAtIso: new Date(row.startsAt as string | Date).toISOString(),
  }));
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function findStaffShowtimeScope(
  database: Knex,
  showtimeId: string,
): Promise<{ showtimeId: string; cinemaId: string } | null> {
  if (!UUID_REGEX.test(showtimeId)) {
    return null;
  }
  const row = await database('showtimes as s')
    .join('rooms as r', 'r.id', 's.room_id')
    .where('s.id', showtimeId)
    .whereIn('s.status', ['on_sale', 'started', 'completed'])
    .first<{ showtimeId: string; cinemaId: string }>(
      's.id as showtimeId',
      'r.cinema_id as cinemaId',
    );
  if (!row) return null;
  return {
    showtimeId: String(row.showtimeId),
    cinemaId: String(row.cinemaId),
  };
}

export async function listAudienceTickets(
  database: Knex,
  showtimeId: string,
): Promise<AudienceTicketRecord[]> {
  const rows = await database('tickets as t')
    .join('bookings as b', 'b.id', 't.booking_id')
    .join('booking_seats as bs', 'bs.id', 't.booking_seat_id')
    .leftJoin('check_ins as ci', 'ci.ticket_id', 't.id')
    .where('b.showtime_id', showtimeId)
    .whereNot('t.status', 'voided')
    .andWhere('b.status', 'confirmed')
    .select(
      't.ticket_code as ticketCode',
      'b.booking_code as bookingCode',
      'b.customer_name as customerName',
      'bs.seat_code as seatCode',
      't.status as ticketStatus',
      'ci.checked_in_at as checkedInAt',
    )
    .orderBy('bs.seat_code', 'asc')
    .orderBy('t.ticket_code', 'asc');
  return rows.map((row) => ({
    ticketCode: String(row.ticketCode),
    bookingCode: String(row.bookingCode),
    customerName: String(row.customerName),
    seatCodes: [String(row.seatCode)],
    ticketStatus: row.ticketStatus as AudienceTicketRecord['ticketStatus'],
    checkInStatus: row.checkedInAt ? 'checked_in' : 'not_checked_in',
    checkedInAtIso: row.checkedInAt
      ? new Date(row.checkedInAt as string | Date).toISOString()
      : null,
  }));
}

export async function getTicketForValidation(
  database: Knex,
  ticketCode: string,
) {
  const row = await database('tickets as t')
    .join('bookings as b', 'b.id', 't.booking_id')
    .join('booking_seats as bs', 'bs.id', 't.booking_seat_id')
    .joinRaw('JOIN showtimes as s ON s.id::text = b.showtime_id')
    .join('rooms as r', 'r.id', 's.room_id')
    .leftJoin('check_ins as ci', 'ci.ticket_id', 't.id')
    .whereRaw('UPPER(t.ticket_code) = UPPER(?)', [ticketCode])
    .first(
      't.id as ticketId',
      't.ticket_code as ticketCode',
      't.status as ticketStatus',
      'b.id as bookingId',
      'b.booking_code as bookingCode',
      'b.customer_name as customerName',
      'b.status as bookingStatus',
      'b.showtime_id as showtimeId',
      'r.cinema_id as cinemaId',
      'bs.seat_code as seatCode',
      'ci.checked_in_at as checkedInAt',
    );
  if (!row) return null;
  return {
    ticketId: String(row.ticketId),
    ticketCode: String(row.ticketCode),
    ticketStatus: String(row.ticketStatus),
    bookingId: String(row.bookingId),
    bookingCode: String(row.bookingCode),
    customerName: String(row.customerName),
    bookingStatus: String(row.bookingStatus),
    showtimeId: String(row.showtimeId),
    cinemaId: String(row.cinemaId),
    seatCodes: [String(row.seatCode)],
    checkedInAt: row.checkedInAt
      ? new Date(row.checkedInAt as string | Date)
      : null,
  };
}
