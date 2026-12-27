import { lockBookableShowtime } from './showtime-booking-lock';
import type { Knex } from 'knex';
import type { SeatHoldSummary } from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';
import {
  actorKey,
  isSameActor,
  type BookingActor,
  type BookingRequestContext,
} from './guest-session';
import {
  HOLD_DURATION_MS,
  ONLINE_SALES_CUTOFF_MS,
  isPgUniqueViolation,
  type CreateHoldInput,
  type CreateHoldResult,
  type HoldDetailItemRecord,
  type HoldDetailRecord,
  type ReleaseHoldResult,
  type ShowtimeOccupancySnapshot,
} from './bookings.repository.types';

export async function getActiveOccupanciesForShowtime(
  db: Knex,
  showtimeId: string,
  actor: BookingActor | null,
): Promise<ShowtimeOccupancySnapshot> {
  const nowRes = await db.raw<{ rows: Array<{ server_now: Date }> }>(
    'SELECT clock_timestamp() AS server_now',
  );
  const serverNow = new Date(nowRes.rows[0]!.server_now);

  const bookingSeatRows = await db('booking_seats as bs')
    .join('bookings as b', 'b.id', 'bs.booking_id')
    .where('bs.showtime_id', showtimeId)
    .andWhere('bs.is_active', true)
    .andWhere(function activeBookingFilter() {
      this.where('b.status', 'confirmed').orWhere(function pendingActive() {
        this.where('b.status', 'pending_payment').andWhere(
          'b.hold_expires_at',
          '>',
          serverNow,
        );
      });
    })
    .select('bs.seat_id', 'b.status as booking_status');

  const soldSeatIds = new Set<string>();
  const heldByOtherSeatIds = new Set<string>();

  for (const row of bookingSeatRows) {
    if (row.booking_status === 'confirmed') {
      soldSeatIds.add(String(row.seat_id));
    } else {
      heldByOtherSeatIds.add(String(row.seat_id));
    }
  }

  const activeHoldRows = await db('seat_hold_items as shi')
    .join('seat_holds as sh', 'sh.id', 'shi.hold_id')
    .where('sh.showtime_id', showtimeId)
    .andWhere('sh.status', 'active')
    .andWhere('sh.expires_at', '>', serverNow)
    .andWhere('shi.is_active', true)
    .select(
      'sh.id as hold_id',
      'sh.holder_type',
      'sh.user_id',
      'sh.guest_session_hash',
      'sh.expires_at',
      'shi.seat_id',
      'shi.unit_price_vnd',
      'shi.is_student',
    );

  let activeHold: SeatHoldSummary | null = null;
  const mySeatIds: string[] = [];
  const students: string[] = [];
  let mySubtotalVnd = 0;

  for (const row of activeHoldRows) {
    const seatId = String(row.seat_id);
    const isMine =
      actor !== null &&
      isSameActor(actor, {
        holderType: row.holder_type as 'user' | 'guest',
        userId: row.user_id ? String(row.user_id) : null,
        guestSessionHash: row.guest_session_hash
          ? String(row.guest_session_hash)
          : null,
      });

    if (isMine) {
      mySeatIds.push(seatId);
      if (row.is_student) students.push(seatId);
      mySubtotalVnd += Number(row.unit_price_vnd);
      if (!activeHold) {
        activeHold = {
          holdId: String(row.hold_id),
          showtimeId,
          seatIds: mySeatIds,
          expiresAtIso: new Date(row.expires_at).toISOString(),
          subtotalVnd: 0,
        };
      }
    } else {
      heldByOtherSeatIds.add(seatId);
    }
  }

  if (activeHold) {
    activeHold.subtotalVnd = mySubtotalVnd;
    if (students.length) activeHold.studentSeatIds = students;
  }

  return {
    serverNow,
    soldSeatIds,
    heldByOtherSeatIds,
    activeHold,
  };
}

export async function createOrReplaceHoldAtomic(
  db: Knex,
  input: CreateHoldInput,
): Promise<CreateHoldResult> {
  const { showtimeId, startsAt, actor, seats } = input;
  const sortedSeats = [...seats].sort((a, b) => a.id.localeCompare(b.id));
  const seatIds = sortedSeats.map((s) => s.id);
  const seatCodesById = new Map(sortedSeats.map((s) => [s.id, s.code]));

  try {
    return await db.transaction(async (trx) => {
      await lockBookableShowtime(trx, showtimeId);
      // Lock holder key then each requested seat in sorted order to prevent deadlocks
      const lockKeys = [
        `${showtimeId}:holder:${actorKey(actor)}`,
        ...seatIds.map((id) => `${showtimeId}:seat:${id}`),
      ].sort();
      for (const key of lockKeys) {
        await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [
          key,
        ]);
      }

      // Serialize with room edits, then re-read seats using a fresh snapshot.
      if (input.verifyLayout) {
        const room = await trx('rooms as r')
          .join('showtimes as s', 's.room_id', 'r.id')
          .where({ 's.id': showtimeId, 's.status': 'on_sale' })
          .forShare('r')
          .first('r.id');
        const valid =
          room &&
          (await trx('seats')
            .where({ room_id: room.id, is_available: true })
            .whereIn('id', seatIds)
            .select('id'));
        if (!valid || valid.length !== seatIds.length)
          throw new BookingsError(
            409,
            'SEAT_CONFLICT',
            'Sơ đồ phòng đã thay đổi. Vui lòng chọn lại ghế.',
          );
      }
      // Read wall-clock time strictly AFTER lock acquisition so wait duration is accounted for
      const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
        'SELECT clock_timestamp() AS server_now',
      );
      const serverNow = new Date(nowRes.rows[0]!.server_now);

      const cutoffMs = startsAt.getTime() - ONLINE_SALES_CUTOFF_MS;
      if (cutoffMs <= serverNow.getTime()) {
        throw new BookingsError(
          409,
          'ONLINE_SALES_CLOSED',
          'Suất chiếu đã ngừng bán vé trực tuyến (trong vòng 15 phút trước giờ chiếu).',
        );
      }

      const expiresAt = new Date(
        Math.min(serverNow.getTime() + HOLD_DURATION_MS, cutoffMs),
      );
      if (expiresAt.getTime() <= serverNow.getTime()) {
        throw new BookingsError(
          409,
          'ONLINE_SALES_CLOSED',
          'Suất chiếu đã ngừng bán vé trực tuyến (trong vòng 15 phút trước giờ chiếu).',
        );
      }

      // Lazy-expire any expired active holds in this showtime (0s expiration lag)
      const expiredHoldIds = await trx('seat_holds')
        .where('showtime_id', showtimeId)
        .andWhere('status', 'active')
        .andWhere('expires_at', '<=', serverNow)
        .update(
          {
            status: 'expired',
            updated_at: serverNow,
          },
          ['id'],
        );

      const lazyReleasedSeatIds: string[] = [];
      if (expiredHoldIds.length > 0) {
        const expiredHoldItems = (await trx('seat_hold_items')
          .whereIn(
            'hold_id',
            expiredHoldIds.map((r) => r.id),
          )
          .andWhere('is_active', true)
          .update({ is_active: false }, ['seat_id'])) as Array<{
          seat_id: string;
        }>;
        if (Array.isArray(expiredHoldItems)) {
          lazyReleasedSeatIds.push(
            ...expiredHoldItems.map((r) => String(r.seat_id)),
          );
        }
      }

      // Lazy-expire any expired pending_payment bookings in this showtime
      const expiredBookingIds = await trx('bookings')
        .where('showtime_id', showtimeId)
        .andWhere('status', 'pending_payment')
        .andWhere('hold_expires_at', '<=', serverNow)
        .update(
          {
            status: 'expired',
            expired_at: serverNow,
            updated_at: serverNow,
          },
          ['id'],
        );

      if (expiredBookingIds.length > 0) {
        const expiredIds = expiredBookingIds.map((r) => r.id);
        const expiredBookingSeats = (await trx('booking_seats')
          .whereIn('booking_id', expiredIds)
          .andWhere('is_active', true)
          .update({ is_active: false }, ['seat_id'])) as Array<{
          seat_id: string;
        }>;
        if (Array.isArray(expiredBookingSeats)) {
          lazyReleasedSeatIds.push(
            ...expiredBookingSeats.map((r) => String(r.seat_id)),
          );
        }
        await trx('booking_status_history').insert(
          expiredIds.map((id) => ({
            booking_id: id,
            from_status: 'pending_payment',
            to_status: 'expired',
            reason: 'Hết hạn giữ ghế trước khi thanh toán hoàn tất',
            actor_type: 'system',
            actor_id: null,
            created_at: serverNow,
          })),
        );
      }

      // Atomically release existing active hold for the same actor & showtime
      const existingActorHoldsQuery = trx('seat_holds')
        .where('showtime_id', showtimeId)
        .andWhere('status', 'active');

      if (actor.holderType === 'user') {
        existingActorHoldsQuery.andWhere('user_id', actor.userId);
      } else {
        existingActorHoldsQuery.andWhere(
          'guest_session_hash',
          actor.guestSessionHash,
        );
      }

      const releasedActorHolds = await existingActorHoldsQuery.update(
        {
          status: 'released',
          released_at: serverNow,
          updated_at: serverNow,
        },
        ['id'],
      );

      let releasedSeatIds: string[] = [...lazyReleasedSeatIds];
      if (releasedActorHolds.length > 0) {
        const releasedRows = await trx('seat_hold_items')
          .whereIn(
            'hold_id',
            releasedActorHolds.map((r) => r.id),
          )
          .andWhere('is_active', true)
          .select('seat_id');
        releasedSeatIds.push(...releasedRows.map((r) => String(r.seat_id)));
        await trx('seat_hold_items')
          .whereIn(
            'hold_id',
            releasedActorHolds.map((r) => r.id),
          )
          .andWhere('is_active', true)
          .update({ is_active: false });
      }
      releasedSeatIds = Array.from(new Set(releasedSeatIds)).filter(
        (id) => !seatIds.includes(id),
      );

      // Check active conflicts in both booking_seats and seat_hold_items
      const activeBookedSeats = await trx('booking_seats')
        .where('showtime_id', showtimeId)
        .andWhere('is_active', true)
        .whereIn('seat_id', seatIds)
        .select('seat_id', 'seat_code');

      const activeHeldSeats = await trx('seat_hold_items')
        .where('showtime_id', showtimeId)
        .andWhere('is_active', true)
        .whereIn('seat_id', seatIds)
        .select('seat_id', 'seat_code');

      const conflictMap = new Map<string, string>();
      for (const row of [...activeBookedSeats, ...activeHeldSeats]) {
        const sid = String(row.seat_id);
        conflictMap.set(
          sid,
          String(row.seat_code ?? seatCodesById.get(sid) ?? sid),
        );
      }

      if (conflictMap.size > 0) {
        const conflictSeatIds = Array.from(conflictMap.keys());
        const conflictSeatCodes = Array.from(conflictMap.values());
        throw new BookingsError(
          409,
          'SEAT_CONFLICT',
          `Ghế ${conflictSeatCodes.join(', ')} vừa được khách khác giữ hoặc đã bán — sơ đồ đã đồng bộ lại từ hệ thống.`,
          { conflictSeatCodes, conflictSeatIds },
        );
      }

      const [insertedHold] = await trx('seat_holds')
        .insert({
          showtime_id: showtimeId,
          holder_type: actor.holderType,
          user_id: actor.holderType === 'user' ? actor.userId : null,
          guest_session_hash:
            actor.holderType === 'guest' ? actor.guestSessionHash : null,
          status: 'active',
          expires_at: expiresAt,
          created_at: serverNow,
          updated_at: serverNow,
        })
        .returning(['id']);

      const holdId = String(insertedHold.id);

      await trx('seat_hold_items').insert(
        sortedSeats.map((seat) => ({
          hold_id: holdId,
          showtime_id: showtimeId,
          seat_id: seat.id,
          seat_code: seat.code,
          seat_type: seat.type,
          is_student: input.studentSeatIds?.includes(seat.id) ?? false,
          seat_count: seat.seatCount,
          unit_price_vnd: seat.priceVnd,
          is_active: true,
          created_at: serverNow,
        })),
      );

      const subtotalVnd = sortedSeats.reduce(
        (sum, seat) => sum + seat.priceVnd,
        0,
      );

      return {
        holdId,
        showtimeId,
        seatIds: sortedSeats.map((s) => s.id),
        seatCodes: sortedSeats.map((s) => s.code),
        expiresAt,
        serverNow,
        subtotalVnd,
        releasedSeatIds,
      };
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      const fallbackCodes = sortedSeats.map((s) => s.code);
      throw new BookingsError(
        409,
        'SEAT_CONFLICT',
        `Ghế ${fallbackCodes.join(', ')} vừa được khách khác giữ — sơ đồ đã đồng bộ lại từ hệ thống.`,
        {
          conflictSeatCodes: fallbackCodes,
          conflictSeatIds: seatIds,
        },
      );
    }
    throw err;
  }
}

export async function releaseHold(
  db: Knex,
  holdId: string,
  actor: BookingActor | null,
): Promise<ReleaseHoldResult> {
  return db.transaction(async (trx) => {
    const hold = await trx('seat_holds')
      .where('id', holdId)
      .forUpdate()
      .first();

    if (!hold) {
      throw new BookingsError(
        404,
        'HOLD_NOT_FOUND',
        'Không tìm thấy phiên giữ ghế.',
      );
    }

    const isOwner =
      actor !== null &&
      isSameActor(actor, {
        holderType: hold.holder_type as 'user' | 'guest',
        userId: hold.user_id ? String(hold.user_id) : null,
        guestSessionHash: hold.guest_session_hash
          ? String(hold.guest_session_hash)
          : null,
      });

    if (!isOwner) {
      throw new BookingsError(
        403,
        'HOLD_FORBIDDEN',
        'Bạn không có quyền giải phóng phiên giữ ghế này.',
      );
    }

    if (hold.status === 'converted') {
      throw new BookingsError(
        409,
        'HOLD_ALREADY_CLOSED',
        'Phiên giữ ghế đã chuyển thành đơn đặt chỗ.',
      );
    }

    if (hold.status === 'released' || hold.status === 'expired') {
      return {
        released: true,
        holdId,
        status: hold.status as 'released' | 'expired',
        showtimeId: String(hold.showtime_id),
      };
    }

    // Read wall-clock time strictly AFTER acquiring the FOR UPDATE row lock
    const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0]!.server_now);

    const expiresAt = new Date(hold.expires_at);
    const nextStatus: 'released' | 'expired' =
      expiresAt.getTime() <= serverNow.getTime() ? 'expired' : 'released';

    await trx('seat_holds')
      .where('id', holdId)
      .update({
        status: nextStatus,
        released_at: nextStatus === 'released' ? serverNow : hold.released_at,
        updated_at: serverNow,
      });

    const releasedItems = await trx('seat_hold_items')
      .where('hold_id', holdId)
      .andWhere('is_active', true)
      .update({ is_active: false }, ['seat_id']);

    return {
      released: true,
      holdId,
      status: nextStatus,
      showtimeId: String(hold.showtime_id),
      seatIds: Array.isArray(releasedItems)
        ? releasedItems.map((item) => String(item.seat_id))
        : [],
    };
  });
}

export async function getHoldById(
  db: Knex,
  holdId: string,
  context: BookingRequestContext,
): Promise<HoldDetailRecord> {
  return db.transaction(async (trx) => {
    const hold = await trx('seat_holds')
      .where('id', holdId)
      .forUpdate()
      .first();

    if (!hold) {
      throw new BookingsError(
        404,
        'HOLD_NOT_FOUND',
        'Không tìm thấy phiên giữ ghế.',
      );
    }

    const matchesUser =
      context.auth !== null &&
      hold.holder_type === 'user' &&
      hold.user_id !== null &&
      String(hold.user_id) === context.auth.userId;
    const matchesGuest =
      context.guestSessionHash !== null &&
      hold.holder_type === 'guest' &&
      hold.guest_session_hash !== null &&
      String(hold.guest_session_hash) === context.guestSessionHash;

    if (!matchesUser && !matchesGuest) {
      throw new BookingsError(
        403,
        'HOLD_FORBIDDEN',
        'Bạn không có quyền truy cập phiên giữ ghế này.',
      );
    }

    if (hold.status === 'converted') {
      throw new BookingsError(
        409,
        'HOLD_ALREADY_CONVERTED',
        'Phiên giữ ghế đã được chuyển thành đơn đặt chỗ.',
      );
    }

    const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0]!.server_now);
    const expiresAt = new Date(hold.expires_at);

    if (hold.status === 'released') {
      throw new BookingsError(
        409,
        'HOLD_EXPIRED',
        'Phiên giữ ghế đã được giải phóng. Vui lòng chọn lại ghế.',
      );
    }

    if (
      hold.status === 'expired' ||
      expiresAt.getTime() <= serverNow.getTime()
    ) {
      if (hold.status === 'active') {
        await trx('seat_holds')
          .where('id', holdId)
          .update({ status: 'expired', updated_at: serverNow });
        await trx('seat_hold_items')
          .where('hold_id', holdId)
          .andWhere('is_active', true)
          .update({ is_active: false });
      }
      throw new BookingsError(
        409,
        'HOLD_EXPIRED',
        'Phiên giữ ghế đã hết hạn. Vui lòng quay lại chọn ghế mới.',
      );
    }

    const itemRows = await trx('seat_hold_items')
      .where('hold_id', holdId)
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

    const seats: HoldDetailItemRecord[] = itemRows.map((row) => ({
      seatId: String(row.seat_id),
      seatCode: String(row.seat_code),
      isStudent: row.is_student || undefined,
      seatType: row.seat_type as 'standard' | 'vip' | 'couple',
      seatCount: Number(row.seat_count) === 2 ? 2 : 1,
      unitPriceVnd: Number(row.unit_price_vnd),
    }));

    return {
      holdId: String(hold.id),
      showtimeId: String(hold.showtime_id),
      seats,
      seatsSubtotalVnd: seats.reduce((sum, s) => sum + s.unitPriceVnd, 0),
      expiresAt,
      serverNow,
    };
  });
}
