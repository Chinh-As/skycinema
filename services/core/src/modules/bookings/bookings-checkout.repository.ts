import { lockBookableShowtime } from './showtime-booking-lock';
import type { Knex } from 'knex';
import {
  MAX_CINEMA_UNIT_PRICE,
  type BookingStatusDto,
} from '@skycinema/contracts';
import { z } from 'zod';
import { BookingsError } from './bookings.errors';
import { priceCombos } from './price-combos';
import {
  ONLINE_SALES_CUTOFF_MS,
  UUID_REGEX,
  generateBookingCode,
  parseShowtimeSnapshot,
  type BookingDetailRecord,
  type BookingShowtimeSnapshot,
  type CreateBookingFromHoldInput,
  type UserBookingSummaryRecord,
  type UserBookingsListResult,
} from './bookings.repository.types';

async function hydrateBookingDetail(
  trx: Knex.Transaction,
  bookingRow: Record<string, unknown>,
  serverNow: Date,
): Promise<BookingDetailRecord> {
  const bookingId = String(bookingRow.id);
  const refundStatus =
    (bookingRow.refund_status as BookingDetailRecord['refundStatus']) ?? 'none';
  const refundJob =
    refundStatus !== 'none'
      ? await trx('core_refund_jobs')
          .where({ booking_id: bookingId })
          .orderBy('created_at', 'desc')
          .first('amount_vnd')
      : undefined;
  const refundAmountVnd =
    refundStatus !== 'none'
      ? Number(refundJob?.amount_vnd ?? bookingRow.total_vnd)
      : 0;
  const [seatRows, comboRows, ticketRows, historyRows] = await Promise.all([
    trx('booking_seats')
      .where('booking_id', bookingId)
      .orderBy('seat_code', 'asc')
      .select(
        'seat_id',
        'seat_code',
        'seat_type',
        'is_student',
        'seat_count',
        'unit_price_vnd',
      ),
    trx('booking_combos')
      .where('booking_id', bookingId)
      .orderBy('created_at', 'asc')
      .select(
        'combo_id',
        'combo_name',
        'quantity',
        'unit_price_vnd',
        'line_total_vnd',
      ),
    trx('tickets')
      .leftJoin('booking_seats', 'tickets.booking_seat_id', 'booking_seats.id')
      .where('tickets.booking_id', bookingId)
      .orderBy('tickets.issued_at', 'asc')
      .select(
        'tickets.ticket_code',
        'tickets.qr_payload',
        'tickets.status',
        'tickets.issued_at',
        'booking_seats.seat_code',
      ),
    trx('booking_status_history')
      .where('booking_id', bookingId)
      .orderBy('created_at', 'asc')
      .select('from_status', 'to_status', 'reason', 'actor_type', 'created_at'),
  ]);

  return {
    id: bookingId,
    bookingCode: String(bookingRow.booking_code),
    showtimeId: String(bookingRow.showtime_id),
    showtimeSnapshot: parseShowtimeSnapshot(bookingRow.showtime_snapshot),
    userId: bookingRow.user_id ? String(bookingRow.user_id) : null,
    guestSessionHash: bookingRow.guest_session_hash
      ? String(bookingRow.guest_session_hash)
      : null,
    customerName: String(bookingRow.customer_name),
    customerEmail: String(bookingRow.customer_email),
    customerPhone: String(bookingRow.customer_phone),
    seatsSubtotalVnd: Number(bookingRow.seats_subtotal_vnd),
    combosSubtotalVnd: Number(bookingRow.combos_subtotal_vnd),
    totalVnd: Number(bookingRow.total_vnd),
    status: bookingRow.status as BookingStatusDto,
    holdExpiresAt: new Date(bookingRow.hold_expires_at as string | Date),
    confirmedAt: bookingRow.confirmed_at
      ? new Date(bookingRow.confirmed_at as string | Date)
      : null,
    cancelledAt: bookingRow.cancelled_at
      ? new Date(bookingRow.cancelled_at as string | Date)
      : null,
    expiredAt: bookingRow.expired_at
      ? new Date(bookingRow.expired_at as string | Date)
      : null,
    createdAt: new Date(bookingRow.created_at as string | Date),
    serverNow,
    paymentTransactionRef: bookingRow.payment_transaction_ref
      ? String(bookingRow.payment_transaction_ref)
      : null,
    seats: seatRows.map((row) => ({
      seatId: String(row.seat_id),
      seatCode: String(row.seat_code),
      isStudent: row.is_student || undefined,
      seatType: row.seat_type as 'standard' | 'vip' | 'couple',
      seatCount: (Number(row.seat_count) === 2 ? 2 : 1) as 1 | 2,
      unitPriceVnd: Number(row.unit_price_vnd),
    })),
    combos: comboRows.map((row) => ({
      comboId: String(row.combo_id),
      comboName: String(row.combo_name),
      quantity: Number(row.quantity),
      unitPriceVnd: Number(row.unit_price_vnd),
      lineTotalVnd: Number(row.line_total_vnd),
    })),
    tickets: ticketRows.map((ticket) => ({
      ticketCode: String(ticket.ticket_code),
      qrPayload: String(ticket.qr_payload),
      status: ticket.status as 'valid' | 'used' | 'voided',
      issuedAtIso: new Date(ticket.issued_at).toISOString(),
      seatCode: String(ticket.seat_code ?? ''),
    })),
    ticket: ticketRows[0]
      ? {
          ticketCode: String(ticketRows[0].ticket_code),
          qrPayload: String(ticketRows[0].qr_payload),
          status: ticketRows[0].status as 'valid' | 'used' | 'voided',
          issuedAtIso: new Date(ticketRows[0].issued_at).toISOString(),
          seatCode: String(ticketRows[0].seat_code ?? ''),
        }
      : null,
    refundStatus,
    refundAmountVnd,
    statusHistory: historyRows.map((row) => ({
      fromStatus: (row.from_status as BookingStatusDto | null) ?? null,
      toStatus: row.to_status as BookingStatusDto,
      reason: String(row.reason),
      actorType: row.actor_type as
        'user' | 'guest' | 'staff' | 'admin' | 'system' | 'payment_callback',
      createdAtIso: new Date(row.created_at).toISOString(),
    })),
  };
}

async function expirePendingBookingIfNeeded(
  trx: Knex.Transaction,
  row: Record<string, unknown>,
  serverNow: Date,
): Promise<void> {
  if (
    row.status === 'pending_payment' &&
    new Date(row.hold_expires_at as string | Date).getTime() <=
      serverNow.getTime()
  ) {
    const bookingId = String(row.id);
    await trx('bookings').where('id', bookingId).update({
      status: 'expired',
      expired_at: serverNow,
      updated_at: serverNow,
    });
    await trx('booking_seats')
      .where('booking_id', bookingId)
      .andWhere('is_active', true)
      .update({ is_active: false });
    await trx('booking_status_history').insert({
      booking_id: bookingId,
      from_status: 'pending_payment',
      to_status: 'expired',
      reason: 'Hết hạn giữ ghế trước khi thanh toán hoàn tất',
      actor_type: 'system',
      actor_id: null,
      created_at: serverNow,
    });
    row.status = 'expired';
    row.expired_at = serverNow;
  }
}

export async function createBookingFromHold(
  db: Knex,
  input: CreateBookingFromHoldInput,
): Promise<BookingDetailRecord> {
  return db.transaction(async (trx) => {
    // Plain reads (no row locks) to determine seat advisory lock keys in the
    // exact same sorted order used by createOrReplaceHoldAtomic (deadlock-free).
    const holdMeta = await trx('seat_holds')
      .where('id', input.holdId)
      .first<{ showtime_id: string }>('showtime_id');
    if (holdMeta) {
      await lockBookableShowtime(trx, String(holdMeta.showtime_id));
      const seatRows = await trx('seat_hold_items')
        .where('hold_id', input.holdId)
        .andWhere('is_active', true)
        .select<{ seat_id: string }[]>('seat_id');
      const seatLockKeys = Array.from(
        new Set(
          seatRows.map(
            (row) =>
              `${String(holdMeta.showtime_id)}:seat:${String(row.seat_id)}`,
          ),
        ),
      ).sort();
      for (const key of seatLockKeys) {
        await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [
          key,
        ]);
      }
    }

    await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [
      `hold:${input.holdId}`,
    ]);

    const hold = await trx('seat_holds')
      .where('id', input.holdId)
      .forUpdate()
      .first();

    if (!hold) {
      throw new BookingsError(
        404,
        'HOLD_NOT_FOUND',
        'Không tìm thấy phiên giữ ghế.',
      );
    }

    let priced = input.combos;
    if (input.cinemaSelections?.length) {
      const ids = input.cinemaSelections
        .map((item) => item.comboId)
        .filter((id) => z.uuid().safeParse(id).success);
      const catalog = await trx('combos as c')
        .join('cinemas as v', 'v.id', 'c.cinema_id')
        .where({
          'c.cinema_id': input.showtimeSnapshot.cinemaId,
          'c.is_active': true,
          'v.is_active': true,
        })
        .whereIn('c.id', ids)
        .where('c.price_vnd', '<=', MAX_CINEMA_UNIT_PRICE)
        .select(
          'c.id',
          'c.name',
          'c.description',
          'c.price_vnd as priceVnd',
          'c.is_active as isActive',
        )
        .forShare();
      priced = priceCombos(input.cinemaSelections, catalog);
    }

    // Read wall-clock time strictly AFTER acquiring the FOR UPDATE row lock
    const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0]!.server_now);

    const matchesUser =
      input.context.auth !== null &&
      hold.holder_type === 'user' &&
      hold.user_id !== null &&
      String(hold.user_id) === input.context.auth.userId;
    const matchesGuest =
      input.context.guestSessionHash !== null &&
      hold.holder_type === 'guest' &&
      hold.guest_session_hash !== null &&
      String(hold.guest_session_hash) === input.context.guestSessionHash;

    if (!matchesUser && !matchesGuest) {
      throw new BookingsError(
        403,
        'HOLD_FORBIDDEN',
        'Bạn không có quyền tạo đặt chỗ từ phiên giữ ghế này.',
      );
    }

    if (hold.status === 'converted') {
      throw new BookingsError(
        409,
        'HOLD_ALREADY_CONVERTED',
        'Phiên giữ ghế đã được chuyển thành đơn đặt chỗ.',
      );
    }

    const holdExpiresAt = new Date(hold.expires_at);
    if (hold.status === 'released') {
      throw new BookingsError(
        409,
        'HOLD_EXPIRED',
        'Phiên giữ ghế đã được giải phóng. Vui lòng chọn lại ghế.',
      );
    }

    if (
      hold.status === 'expired' ||
      holdExpiresAt.getTime() <= serverNow.getTime()
    ) {
      if (hold.status === 'active') {
        await trx('seat_holds')
          .where('id', input.holdId)
          .update({ status: 'expired', updated_at: serverNow });
        await trx('seat_hold_items')
          .where('hold_id', input.holdId)
          .andWhere('is_active', true)
          .update({ is_active: false });
      }
      throw new BookingsError(
        409,
        'HOLD_EXPIRED',
        'Phiên giữ ghế đã hết hạn. Vui lòng quay lại chọn ghế mới.',
      );
    }

    if (
      input.startsAt.getTime() - ONLINE_SALES_CUTOFF_MS <=
      serverNow.getTime()
    ) {
      throw new BookingsError(
        409,
        'ONLINE_SALES_CLOSED',
        'Suất chiếu đã ngừng bán vé trực tuyến (trong vòng 15 phút trước giờ chiếu).',
      );
    }

    const holdItems = await trx('seat_hold_items')
      .where('hold_id', input.holdId)
      .andWhere('is_active', true)
      .orderBy('seat_code', 'asc')
      .select(
        'seat_id',
        'seat_code',
        'seat_type',
        'is_student',
        'seat_count',
        'unit_price_vnd',
      );

    if (holdItems.length === 0) {
      throw new BookingsError(
        409,
        'HOLD_EXPIRED',
        'Không còn ghế hiệu lực trong phiên giữ ghế này.',
      );
    }

    const seats = holdItems.map((row) => ({
      seatId: String(row.seat_id),
      seatCode: String(row.seat_code),
      isStudent: row.is_student || undefined,
      seatType: row.seat_type as 'standard' | 'vip' | 'couple',
      seatCount: (Number(row.seat_count) === 2 ? 2 : 1) as 1 | 2,
      unitPriceVnd: Number(row.unit_price_vnd),
    }));

    const seatsSubtotalVnd = seats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
    const combos = priced.map((c) => ({
      comboId: c.comboId,
      comboName: c.comboName,
      quantity: c.quantity,
      unitPriceVnd: c.unitPriceVnd,
      lineTotalVnd: c.quantity * c.unitPriceVnd,
    }));
    const combosSubtotalVnd = combos.reduce(
      (sum, c) => sum + c.lineTotalVnd,
      0,
    );
    const totalVnd = seatsSubtotalVnd + combosSubtotalVnd;

    // Q2: seamless Guest -> Customer claim when browser carries both auth + guest hold cookie.
    // Once claimed by a user, clear guest_session_hash so a lingering guest cookie cannot retain owner access.
    const finalUserId =
      input.context.auth?.userId ??
      (hold.user_id ? String(hold.user_id) : null);
    const finalGuestSessionHash = finalUserId
      ? null
      : (input.context.guestSessionHash ??
        (hold.guest_session_hash ? String(hold.guest_session_hash) : null));

    await trx('seat_holds').where('id', input.holdId).update({
      status: 'converted',
      converted_at: serverNow,
      updated_at: serverNow,
    });

    await trx('seat_hold_items')
      .where('hold_id', input.holdId)
      .andWhere('is_active', true)
      .update({ is_active: false });

    const bookingCode = generateBookingCode(serverNow);
    const [insertedBooking] = await trx('bookings')
      .insert({
        booking_code: bookingCode,
        seat_hold_id: input.holdId,
        showtime_id: String(hold.showtime_id),
        showtime_snapshot: JSON.stringify(input.showtimeSnapshot),
        user_id: finalUserId,
        guest_session_hash: finalGuestSessionHash,
        customer_name: input.customerName,
        customer_email: input.customerEmail,
        customer_phone: input.customerPhone,
        seats_subtotal_vnd: seatsSubtotalVnd,
        combos_subtotal_vnd: combosSubtotalVnd,
        total_vnd: totalVnd,
        status: 'pending_payment',
        hold_expires_at: holdExpiresAt,
        created_at: serverNow,
        updated_at: serverNow,
      })
      .returning(['id']);

    const bookingId = String(insertedBooking.id);

    await trx('booking_seats').insert(
      seats.map((seat) => ({
        booking_id: bookingId,
        showtime_id: String(hold.showtime_id),
        seat_id: seat.seatId,
        seat_code: seat.seatCode,
        seat_type: seat.seatType,
        is_student: seat.isStudent ?? false,
        seat_count: seat.seatCount,
        unit_price_vnd: seat.unitPriceVnd,
        is_active: true,
        created_at: serverNow,
      })),
    );

    if (combos.length > 0) {
      await trx('booking_combos').insert(
        combos.map((combo) => ({
          booking_id: bookingId,
          combo_id: combo.comboId,
          combo_name: combo.comboName,
          quantity: combo.quantity,
          unit_price_vnd: combo.unitPriceVnd,
          line_total_vnd: combo.lineTotalVnd,
          created_at: serverNow,
        })),
      );
    }

    const actorType = finalUserId ? 'user' : 'guest';
    const actorId = finalUserId ?? finalGuestSessionHash;
    const reason = 'Khởi tạo đơn đặt chỗ từ phiên giữ ghế';

    await trx('booking_status_history').insert({
      booking_id: bookingId,
      from_status: null,
      to_status: 'pending_payment',
      reason,
      actor_type: actorType,
      actor_id: actorId,
      created_at: serverNow,
    });

    return {
      id: bookingId,
      bookingCode,
      showtimeId: String(hold.showtime_id),
      showtimeSnapshot: { ...input.showtimeSnapshot },
      userId: finalUserId,
      guestSessionHash: finalGuestSessionHash,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone,
      seatsSubtotalVnd,
      combosSubtotalVnd,
      totalVnd,
      status: 'pending_payment',
      holdExpiresAt,
      confirmedAt: null,
      cancelledAt: null,
      expiredAt: null,
      createdAt: serverNow,
      serverNow,
      paymentTransactionRef: null,
      seats,
      combos,
      ticket: null,
      statusHistory: [
        {
          fromStatus: null,
          toStatus: 'pending_payment',
          reason,
          actorType,
          createdAtIso: serverNow.toISOString(),
        },
      ],
    };
  });
}

export async function findBookingByIdOrCode(
  db: Knex,
  idOrCode: string,
): Promise<BookingDetailRecord | null> {
  const normalized = idOrCode.trim();
  if (!normalized) return null;

  return db.transaction(async (trx) => {
    const query = trx('bookings').forUpdate();
    if (UUID_REGEX.test(normalized)) {
      query.where('id', normalized);
    } else {
      query.whereRaw('UPPER(booking_code) = UPPER(?)', [normalized]);
    }

    const row = await query.first();
    if (!row) return null;

    // Read wall-clock time strictly AFTER acquiring the FOR UPDATE row lock
    const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0]!.server_now);

    await expirePendingBookingIfNeeded(trx, row, serverNow);
    return hydrateBookingDetail(trx, row, serverNow);
  });
}

export async function lookupBookingByCodeAndEmail(
  db: Knex,
  bookingCode: string,
  email: string,
): Promise<BookingDetailRecord | null> {
  return db.transaction(async (trx) => {
    const row = await trx('bookings')
      .whereRaw('UPPER(booking_code) = UPPER(?)', [bookingCode.trim()])
      .whereRaw('LOWER(customer_email) = LOWER(?)', [email.trim()])
      .forUpdate()
      .first();

    if (!row) return null;

    // Read wall-clock time strictly AFTER acquiring the FOR UPDATE row lock
    const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0]!.server_now);

    await expirePendingBookingIfNeeded(trx, row, serverNow);
    return hydrateBookingDetail(trx, row, serverNow);
  });
}

export async function findHistoricalShowtimeSnapshot(
  db: Knex,
  showtimeId: string,
): Promise<BookingShowtimeSnapshot | null> {
  if (!UUID_REGEX.test(showtimeId)) {
    return null;
  }

  try {
    const row = await db('showtimes as s')
      .join('rooms as r', 's.room_id', 'r.id')
      .join('cinemas as c', 'r.cinema_id', 'c.id')
      .join('movies as m', 's.movie_id', 'm.id')
      .where('s.id', showtimeId)
      .first<{
        showtime_id: string;
        movie_id: string;
        movie_title: string;
        age_rating: string;
        format: string;
        cinema_id: string;
        cinema_name: string;
        room_name: string;
        starts_at: Date | string;
      }>({
        showtime_id: 's.id',
        movie_id: 'm.id',
        movie_title: 'm.title',
        age_rating: 'm.age_rating',
        format: 's.format',
        cinema_id: 'c.id',
        cinema_name: 'c.name',
        room_name: 'r.name',
        starts_at: 's.starts_at',
      });

    if (!row) return null;

    return {
      showtimeId: String(row.showtime_id),
      movieId: String(row.movie_id),
      movieTitle: String(row.movie_title),
      ageRating: String(row.age_rating),
      formatLabel: String(row.format),
      cinemaId: String(row.cinema_id),
      cinemaName: String(row.cinema_name),
      roomName: String(row.room_name),
      startsAtIso: new Date(row.starts_at).toISOString(),
    };
  } catch {
    return null;
  }
}

export async function listBookingsByUserId(
  db: Knex,
  userId: string,
  options?: { limit?: number },
): Promise<UserBookingsListResult> {
  const safeLimit = Math.max(
    1,
    Math.min(200, Math.trunc(options?.limit ?? 200)),
  );
  return db.transaction(async (trx) => {
    const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0]!.server_now);

    const expiredRows = await trx('bookings')
      .where({ user_id: userId, status: 'pending_payment' })
      .andWhere('hold_expires_at', '<=', serverNow)
      .forUpdate()
      .skipLocked()
      .select<{ id: string }[]>('id');

    if (expiredRows.length > 0) {
      const expiredIds = expiredRows.map((row) => String(row.id));
      await trx('bookings').whereIn('id', expiredIds).update({
        status: 'expired',
        expired_at: serverNow,
        updated_at: serverNow,
      });
      await trx('booking_seats')
        .whereIn('booking_id', expiredIds)
        .andWhere('is_active', true)
        .update({ is_active: false });
      await trx('booking_status_history').insert(
        expiredIds.map((bookingId) => ({
          booking_id: bookingId,
          from_status: 'pending_payment',
          to_status: 'expired',
          reason: 'Hết hạn giữ ghế trước khi thanh toán hoàn tất',
          actor_type: 'system',
          actor_id: null,
          created_at: serverNow,
        })),
      );
    }

    const rows = await trx('bookings as b')
      .joinRaw('LEFT JOIN showtimes as s ON s.id::text = b.showtime_id')
      .leftJoin('rooms as r', 'r.id', 's.room_id')
      .leftJoin('cinemas as c', 'c.id', 'r.cinema_id')
      .leftJoin('movies as m', 'm.id', 's.movie_id')
      .where('b.user_id', userId)
      .orderBy('b.created_at', 'desc')
      .orderBy('b.id', 'desc')
      .limit(safeLimit)
      .select<Record<string, unknown>[]>(
        'b.id',
        'b.booking_code',
        'b.showtime_id',
        'b.showtime_snapshot',
        'b.status',
        'b.total_vnd',
        'b.hold_expires_at',
        'b.created_at',
        'b.refund_status',
        trx.raw(
          '(select amount_vnd from core_refund_jobs where booking_id=b.id order by created_at desc limit 1) as refund_job_amount',
        ),
        's.id as joined_showtime_id',
        's.format as joined_format',
        's.starts_at as joined_starts_at',
        'm.id as joined_movie_id',
        'm.title as joined_movie_title',
        'm.age_rating as joined_age_rating',
        'c.id as joined_cinema_id',
        'c.name as joined_cinema_name',
        'r.name as joined_room_name',
      );

    if (rows.length === 0) {
      return { bookings: [], serverNow };
    }

    const bookingIds = rows.map((row) => String(row.id));
    const seatRows = await trx('booking_seats')
      .whereIn('booking_id', bookingIds)
      .orderBy('seat_code', 'asc')
      .select(
        'booking_id',
        'seat_code',
        'seat_type',
        'is_student',
        'seat_count',
        'unit_price_vnd',
      );

    const seatsByBooking = new Map<string, UserBookingSummaryRecord['seats']>();
    for (const seat of seatRows) {
      const bookingId = String(seat.booking_id);
      const list = seatsByBooking.get(bookingId) ?? [];
      list.push({
        seatCode: String(seat.seat_code),
        isStudent: seat.is_student || undefined,
        seatType: seat.seat_type as 'standard' | 'vip' | 'couple',
        seatCount: (Number(seat.seat_count) === 2 ? 2 : 1) as 1 | 2,
        unitPriceVnd: Number(seat.unit_price_vnd),
      });
      seatsByBooking.set(bookingId, list);
    }

    const bookings: UserBookingSummaryRecord[] = rows.map((row) => {
      const bookingId = String(row.id);
      let showtimeSnapshot = parseShowtimeSnapshot(row.showtime_snapshot);
      if (
        !showtimeSnapshot &&
        row.joined_showtime_id &&
        row.joined_starts_at &&
        row.joined_movie_id &&
        row.joined_cinema_id
      ) {
        showtimeSnapshot = {
          showtimeId: String(row.joined_showtime_id),
          movieId: String(row.joined_movie_id),
          movieTitle: String(row.joined_movie_title ?? ''),
          ageRating: String(row.joined_age_rating ?? 'P'),
          formatLabel: String(row.joined_format ?? '2D'),
          cinemaId: String(row.joined_cinema_id),
          cinemaName: String(row.joined_cinema_name ?? ''),
          roomName: String(row.joined_room_name ?? ''),
          startsAtIso: new Date(
            row.joined_starts_at as string | Date,
          ).toISOString(),
        };
      }
      const refundStatus =
        (row.refund_status as
          UserBookingSummaryRecord['refundStatus'] | null) ?? 'none';
      const refundAmountVnd =
        refundStatus !== 'none'
          ? Number(row.refund_job_amount ?? row.total_vnd)
          : 0;
      return {
        id: bookingId,
        bookingCode: String(row.booking_code),
        showtimeId: String(row.showtime_id),
        showtimeSnapshot,
        status: row.status as BookingStatusDto,
        totalVnd: Number(row.total_vnd),
        holdExpiresAt: new Date(row.hold_expires_at as string | Date),
        createdAt: new Date(row.created_at as string | Date),
        refundStatus,
        refundAmountVnd,
        seats: seatsByBooking.get(bookingId) ?? [],
      };
    });

    return { bookings, serverNow };
  });
}
