import { randomBytes } from 'node:crypto';
import {
  MAX_CINEMA_UNIT_PRICE,
  type CreateBookingRequest,
} from '@skycinema/contracts';
import { z } from 'zod';
import { priceCombos } from './price-combos';
import type { Knex } from 'knex';
import type {
  BookingStatusDto,
  BookingTicketDto,
  PaymentCallbackAck,
  PaymentCallbackPayload,
  SeatHoldSummary,
  SeatLayoutItem,
} from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';
import {
  actorKey,
  isSameActor,
  type BookingActor,
  type BookingRequestContext,
} from './guest-session';

export const HOLD_DURATION_MS = 5 * 60_000;
export const ONLINE_SALES_CUTOFF_MS = 15 * 60_000;

export interface ShowtimeOccupancySnapshot {
  serverNow: Date;
  soldSeatIds: Set<string>;
  heldByOtherSeatIds: Set<string>;
  activeHold: SeatHoldSummary | null;
}

export interface CreateHoldInput {
  showtimeId: string;
  startsAt: Date;
  actor: BookingActor;
  seats: readonly SeatLayoutItem[];
}

export interface CreateHoldResult {
  holdId: string;
  showtimeId: string;
  seatIds: string[];
  seatCodes: string[];
  expiresAt: Date;
  serverNow: Date;
  subtotalVnd: number;
}

export interface ReleaseHoldResult {
  released: true;
  holdId: string;
  status: 'released' | 'expired';
}

export interface HoldDetailItemRecord {
  seatId: string;
  seatCode: string;
  seatType: 'standard' | 'vip' | 'couple';
  seatCount: 1 | 2;
  unitPriceVnd: number;
}

export interface HoldDetailRecord {
  holdId: string;
  showtimeId: string;
  seats: HoldDetailItemRecord[];
  seatsSubtotalVnd: number;
  expiresAt: Date;
  serverNow: Date;
}

export interface CreateBookingComboLineInput {
  comboId: string;
  comboName: string;
  quantity: number;
  unitPriceVnd: number;
}

export interface BookingShowtimeSnapshot {
  showtimeId: string;
  movieId: string;
  movieTitle: string;
  ageRating: string;
  formatLabel: string;
  cinemaId: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
}

export interface CreateBookingFromHoldInput {
  holdId: string;
  startsAt: Date;
  showtimeSnapshot: BookingShowtimeSnapshot;
  context: BookingRequestContext;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  combos: readonly CreateBookingComboLineInput[];
  cinemaSelections?: CreateBookingRequest['combos'];
}

export interface BookingDetailRecord {
  id: string;
  bookingCode: string;
  showtimeId: string;
  showtimeSnapshot: BookingShowtimeSnapshot | null;
  userId: string | null;
  guestSessionHash: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  seatsSubtotalVnd: number;
  combosSubtotalVnd: number;
  totalVnd: number;
  status: BookingStatusDto;
  holdExpiresAt: Date;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  expiredAt: Date | null;
  createdAt: Date;
  serverNow: Date;
  paymentTransactionRef: string | null;
  seats: Array<{
    seatId: string;
    seatCode: string;
    seatType: 'standard' | 'vip' | 'couple';
    seatCount: 1 | 2;
    unitPriceVnd: number;
  }>;
  combos: Array<{
    comboId: string;
    comboName: string;
    quantity: number;
    unitPriceVnd: number;
    lineTotalVnd: number;
  }>;
  ticket: BookingTicketDto | null;
  statusHistory: Array<{
    fromStatus: BookingStatusDto | null;
    toStatus: BookingStatusDto;
    reason: string;
    actorType:
      'user' | 'guest' | 'staff' | 'admin' | 'system' | 'payment_callback';
    createdAtIso: string;
  }>;
}

export interface BookingsRepository {
  getActiveOccupanciesForShowtime(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeOccupancySnapshot>;

  createOrReplaceHoldAtomic(input: CreateHoldInput): Promise<CreateHoldResult>;

  getHoldById(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<HoldDetailRecord>;

  releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseHoldResult>;

  createBookingFromHold(
    input: CreateBookingFromHoldInput,
  ): Promise<BookingDetailRecord>;

  findBookingByIdOrCode(idOrCode: string): Promise<BookingDetailRecord | null>;

  lookupBookingByCodeAndEmail(
    bookingCode: string,
    email: string,
  ): Promise<BookingDetailRecord | null>;

  findHistoricalShowtimeSnapshot?(
    showtimeId: string,
  ): Promise<BookingShowtimeSnapshot | null>;

  setPaymentTransactionRef(bookingId: string, txId: string): Promise<void>;

  countFailedPaymentEvents(bookingId: string): Promise<number>;

  hasPaymentTransactionForBooking(
    bookingId: string,
    txId: string,
  ): Promise<boolean>;

  handlePaymentCallbackAtomic(
    payload: PaymentCallbackPayload,
  ): Promise<PaymentCallbackAck['data']>;
}

const BOOKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateTicketCode(): string {
  const bytes = randomBytes(12);
  let suffix = '';
  for (let i = 0; i < 12; i += 1) {
    suffix += BOOKING_CODE_ALPHABET[bytes[i] % BOOKING_CODE_ALPHABET.length];
  }
  return `TKT-${suffix}`;
}

export function generateBookingCode(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const bytes = randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i += 1) {
    suffix += BOOKING_CODE_ALPHABET[bytes[i] % BOOKING_CODE_ALPHABET.length];
  }
  return `SKC-${y}${m}${d}-${suffix}`;
}

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === '23505';
}

function parseShowtimeSnapshot(raw: unknown): BookingShowtimeSnapshot | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const record = obj as Record<string, unknown>;
  const fields: Array<keyof BookingShowtimeSnapshot> = [
    'showtimeId',
    'movieId',
    'movieTitle',
    'ageRating',
    'formatLabel',
    'cinemaId',
    'cinemaName',
    'roomName',
    'startsAtIso',
  ];
  for (const field of fields) {
    if (typeof record[field] !== 'string' || record[field].length === 0) {
      return null;
    }
  }
  return {
    showtimeId: String(record.showtimeId),
    movieId: String(record.movieId),
    movieTitle: String(record.movieTitle),
    ageRating: String(record.ageRating),
    formatLabel: String(record.formatLabel),
    cinemaId: String(record.cinemaId),
    cinemaName: String(record.cinemaName),
    roomName: String(record.roomName),
    startsAtIso: String(record.startsAtIso),
  };
}

export class PgBookingsRepository implements BookingsRepository {
  private readonly db: Knex;

  constructor(db: Knex) {
    this.db = db;
  }

  async getActiveOccupanciesForShowtime(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeOccupancySnapshot> {
    const nowRes = await this.db.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0].server_now);

    const bookingSeatRows = await this.db('booking_seats as bs')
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

    const activeHoldRows = await this.db('seat_hold_items as shi')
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
      );

    let activeHold: SeatHoldSummary | null = null;
    const mySeatIds: string[] = [];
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
    }

    return {
      serverNow,
      soldSeatIds,
      heldByOtherSeatIds,
      activeHold,
    };
  }

  async createOrReplaceHoldAtomic(
    input: CreateHoldInput,
  ): Promise<CreateHoldResult> {
    const { showtimeId, startsAt, actor, seats } = input;
    const sortedSeats = [...seats].sort((a, b) => a.id.localeCompare(b.id));
    const seatIds = sortedSeats.map((s) => s.id);
    const seatCodesById = new Map(sortedSeats.map((s) => [s.id, s.code]));

    try {
      return await this.db.transaction(async (trx) => {
        // Lock holder key then each requested seat in sorted order to prevent deadlocks
        const lockKeys = [
          `${showtimeId}:holder:${actorKey(actor)}`,
          ...seatIds.map((id) => `${showtimeId}:seat:${id}`),
        ].sort();
        for (const key of lockKeys) {
          await trx.raw(
            'SELECT pg_advisory_xact_lock(hashtextextended(?, 0))',
            [key],
          );
        }

        // Read wall-clock time strictly AFTER lock acquisition so wait duration is accounted for
        const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
          'SELECT clock_timestamp() AS server_now',
        );
        const serverNow = new Date(nowRes.rows[0].server_now);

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

        if (expiredHoldIds.length > 0) {
          await trx('seat_hold_items')
            .whereIn(
              'hold_id',
              expiredHoldIds.map((r) => r.id),
            )
            .andWhere('is_active', true)
            .update({ is_active: false });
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
          await trx('booking_seats')
            .whereIn('booking_id', expiredIds)
            .andWhere('is_active', true)
            .update({ is_active: false });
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

        if (releasedActorHolds.length > 0) {
          await trx('seat_hold_items')
            .whereIn(
              'hold_id',
              releasedActorHolds.map((r) => r.id),
            )
            .andWhere('is_active', true)
            .update({ is_active: false });
        }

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

  async releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseHoldResult> {
    return this.db.transaction(async (trx) => {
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
        };
      }

      // Read wall-clock time strictly AFTER acquiring the FOR UPDATE row lock
      const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
        'SELECT clock_timestamp() AS server_now',
      );
      const serverNow = new Date(nowRes.rows[0].server_now);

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

      await trx('seat_hold_items')
        .where('hold_id', holdId)
        .andWhere('is_active', true)
        .update({ is_active: false });

      return {
        released: true,
        holdId,
        status: nextStatus,
      };
    });
  }

  async getHoldById(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<HoldDetailRecord> {
    return this.db.transaction(async (trx) => {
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
      const serverNow = new Date(nowRes.rows[0].server_now);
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
          'seat_count',
          'unit_price_vnd',
        );

      const seats: HoldDetailItemRecord[] = itemRows.map((row) => ({
        seatId: String(row.seat_id),
        seatCode: String(row.seat_code),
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

  async createBookingFromHold(
    input: CreateBookingFromHoldInput,
  ): Promise<BookingDetailRecord> {
    return this.db.transaction(async (trx) => {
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
      const serverNow = new Date(nowRes.rows[0].server_now);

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
        seatType: row.seat_type as 'standard' | 'vip' | 'couple',
        seatCount: (Number(row.seat_count) === 2 ? 2 : 1) as 1 | 2,
        unitPriceVnd: Number(row.unit_price_vnd),
      }));

      const seatsSubtotalVnd = seats.reduce(
        (sum, s) => sum + s.unitPriceVnd,
        0,
      );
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

      // Q2: seamless Guest -> Customer claim when browser carries both auth + guest hold cookie
      const finalUserId =
        input.context.auth?.userId ??
        (hold.user_id ? String(hold.user_id) : null);
      const finalGuestSessionHash =
        input.context.guestSessionHash ??
        (hold.guest_session_hash ? String(hold.guest_session_hash) : null);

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

  private async hydrateBookingDetail(
    trx: Knex.Transaction,
    bookingRow: Record<string, unknown>,
    serverNow: Date,
  ): Promise<BookingDetailRecord> {
    const bookingId = String(bookingRow.id);
    const [seatRows, comboRows, ticketRow, historyRows] = await Promise.all([
      trx('booking_seats')
        .where('booking_id', bookingId)
        .orderBy('seat_code', 'asc')
        .select(
          'seat_id',
          'seat_code',
          'seat_type',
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
        .where('booking_id', bookingId)
        .first('ticket_code', 'qr_payload', 'status', 'issued_at'),
      trx('booking_status_history')
        .where('booking_id', bookingId)
        .orderBy('created_at', 'asc')
        .select(
          'from_status',
          'to_status',
          'reason',
          'actor_type',
          'created_at',
        ),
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
      ticket: ticketRow
        ? {
            ticketCode: String(ticketRow.ticket_code),
            qrPayload: String(ticketRow.qr_payload),
            status: ticketRow.status as 'valid' | 'used' | 'voided',
            issuedAtIso: new Date(ticketRow.issued_at).toISOString(),
          }
        : null,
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

  async findBookingByIdOrCode(
    idOrCode: string,
  ): Promise<BookingDetailRecord | null> {
    const normalized = idOrCode.trim();
    if (!normalized) return null;

    return this.db.transaction(async (trx) => {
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
      const serverNow = new Date(nowRes.rows[0].server_now);

      if (
        row.status === 'pending_payment' &&
        new Date(row.hold_expires_at).getTime() <= serverNow.getTime()
      ) {
        await trx('bookings').where('id', row.id).update({
          status: 'expired',
          expired_at: serverNow,
          updated_at: serverNow,
        });
        await trx('booking_seats')
          .where('booking_id', row.id)
          .andWhere('is_active', true)
          .update({ is_active: false });
        await trx('booking_status_history').insert({
          booking_id: row.id,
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

      return this.hydrateBookingDetail(trx, row, serverNow);
    });
  }

  async lookupBookingByCodeAndEmail(
    bookingCode: string,
    email: string,
  ): Promise<BookingDetailRecord | null> {
    return this.db.transaction(async (trx) => {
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
      const serverNow = new Date(nowRes.rows[0].server_now);

      if (
        row.status === 'pending_payment' &&
        new Date(row.hold_expires_at).getTime() <= serverNow.getTime()
      ) {
        await trx('bookings').where('id', row.id).update({
          status: 'expired',
          expired_at: serverNow,
          updated_at: serverNow,
        });
        await trx('booking_seats')
          .where('booking_id', row.id)
          .andWhere('is_active', true)
          .update({ is_active: false });
        await trx('booking_status_history').insert({
          booking_id: row.id,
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

      return this.hydrateBookingDetail(trx, row, serverNow);
    });
  }

  async findHistoricalShowtimeSnapshot(
    showtimeId: string,
  ): Promise<BookingShowtimeSnapshot | null> {
    if (!UUID_REGEX.test(showtimeId)) {
      return null;
    }

    try {
      const row = await this.db('showtimes as s')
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

  async setPaymentTransactionRef(
    bookingId: string,
    txId: string,
  ): Promise<void> {
    await this.db('bookings')
      .where('id', bookingId)
      .update({
        payment_transaction_ref: txId,
        updated_at: this.db.raw('clock_timestamp()'),
      });
  }

  async countFailedPaymentEvents(bookingId: string): Promise<number> {
    const row = await this.db('booking_payment_events')
      .where('booking_id', bookingId)
      .whereIn('callback_status', ['failed', 'expired'])
      .count<{ count: string }>('* as count')
      .first();
    return Number(row?.count ?? 0);
  }

  async hasPaymentTransactionForBooking(
    bookingId: string,
    txId: string,
  ): Promise<boolean> {
    const bookingMatch = await this.db('bookings')
      .where('id', bookingId)
      .andWhere('payment_transaction_ref', txId)
      .first('id');
    if (bookingMatch) return true;

    const eventMatch = await this.db('booking_payment_events')
      .where('booking_id', bookingId)
      .andWhere('payment_transaction_id', txId)
      .first('id');
    return Boolean(eventMatch);
  }

  async handlePaymentCallbackAtomic(
    payload: PaymentCallbackPayload,
  ): Promise<PaymentCallbackAck['data']> {
    return this.db.transaction(async (trx) => {
      await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [
        `booking:${payload.bookingRef.trim().toUpperCase()}`,
      ]);

      const existingEvent = await trx('booking_payment_events')
        .where('payment_event_id', payload.paymentEventId)
        .first();

      if (existingEvent) {
        let currentStatus: PaymentCallbackAck['data']['bookingStatus'] =
          'unknown';
        if (existingEvent.booking_id) {
          const bookingRow = await trx('bookings')
            .where('id', existingEvent.booking_id)
            .first('status');
          if (bookingRow?.status) {
            currentStatus = bookingRow.status;
          }
        }
        const outcome =
          existingEvent.handling_outcome as PaymentCallbackAck['data']['outcome'];
        return {
          accepted: true,
          alreadyProcessed: true,
          bookingRef: String(existingEvent.booking_code),
          bookingStatus: currentStatus,
          outcome,
          refundRequired:
            outcome === 'late_payment_refund_required' ||
            outcome === 'amount_mismatch',
        };
      }

      const booking = await trx('bookings')
        .whereRaw('UPPER(booking_code) = UPPER(?)', [payload.bookingRef])
        .forUpdate()
        .first();

      // Read wall-clock time strictly AFTER acquiring the FOR UPDATE row lock
      const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
        'SELECT clock_timestamp() AS server_now',
      );
      const serverNow = new Date(nowRes.rows[0].server_now);

      if (!booking) {
        await trx('booking_payment_events').insert({
          booking_id: null,
          booking_code: payload.bookingRef,
          payment_event_id: payload.paymentEventId,
          payment_transaction_id: payload.paymentTransactionId,
          callback_status: payload.status,
          amount_vnd: payload.amountVnd,
          handling_outcome: 'booking_not_found',
          confirmed_at: new Date(payload.confirmedAtIso),
          received_at: serverNow,
        });
        return {
          accepted: true,
          alreadyProcessed: false,
          bookingRef: payload.bookingRef,
          bookingStatus: 'unknown',
          outcome: 'booking_not_found',
          refundRequired: false,
        };
      }

      const bookingId = String(booking.id);
      const bookingCode = String(booking.booking_code);
      const holdExpiresAt = new Date(booking.hold_expires_at);
      const isWithinHold = holdExpiresAt.getTime() > serverNow.getTime();
      let currentStatus = booking.status as BookingStatusDto;

      if (currentStatus === 'pending_payment' && !isWithinHold) {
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
          reason: 'Hết hạn giữ ghế trước khi nhận callback thanh toán',
          actor_type: 'system',
          actor_id: null,
          created_at: serverNow,
        });
        currentStatus = 'expired';
      }

      if (payload.status === 'failed' || payload.status === 'expired') {
        await trx('booking_payment_events').insert({
          booking_id: bookingId,
          booking_code: bookingCode,
          payment_event_id: payload.paymentEventId,
          payment_transaction_id: payload.paymentTransactionId,
          callback_status: payload.status,
          amount_vnd: payload.amountVnd,
          handling_outcome: 'failed_expired_or_cancelled',
          confirmed_at: new Date(payload.confirmedAtIso),
          received_at: serverNow,
        });
        return {
          accepted: true,
          alreadyProcessed: false,
          bookingRef: bookingCode,
          bookingStatus: currentStatus,
          outcome: 'failed_expired_or_cancelled',
          refundRequired: false,
        };
      }

      // payload.status === 'succeeded'
      if (currentStatus !== 'pending_payment') {
        await trx('booking_payment_events').insert({
          booking_id: bookingId,
          booking_code: bookingCode,
          payment_event_id: payload.paymentEventId,
          payment_transaction_id: payload.paymentTransactionId,
          callback_status: 'succeeded',
          amount_vnd: payload.amountVnd,
          handling_outcome: 'late_payment_refund_required',
          confirmed_at: new Date(payload.confirmedAtIso),
          received_at: serverNow,
        });
        return {
          accepted: true,
          alreadyProcessed: false,
          bookingRef: bookingCode,
          bookingStatus: currentStatus,
          outcome: 'late_payment_refund_required',
          refundRequired: true,
        };
      }

      if (payload.amountVnd !== Number(booking.total_vnd)) {
        await trx('booking_payment_events').insert({
          booking_id: bookingId,
          booking_code: bookingCode,
          payment_event_id: payload.paymentEventId,
          payment_transaction_id: payload.paymentTransactionId,
          callback_status: 'succeeded',
          amount_vnd: payload.amountVnd,
          handling_outcome: 'amount_mismatch',
          confirmed_at: new Date(payload.confirmedAtIso),
          received_at: serverNow,
        });
        return {
          accepted: true,
          alreadyProcessed: false,
          bookingRef: bookingCode,
          bookingStatus: currentStatus,
          outcome: 'amount_mismatch',
          refundRequired: true,
        };
      }

      // Succeeded within hold window & exact amount match -> confirm + issue 1 ticket (Q4)
      await trx('bookings').where('id', bookingId).update({
        status: 'confirmed',
        confirmed_at: serverNow,
        payment_transaction_ref: payload.paymentTransactionId,
        updated_at: serverNow,
      });

      const ticketCode = generateTicketCode();
      const qrPayload = JSON.stringify({
        v: 1,
        ticketCode,
        bookingCode,
      });

      await trx('tickets')
        .insert({
          booking_id: bookingId,
          ticket_code: ticketCode,
          qr_payload: qrPayload,
          status: 'valid',
          issued_at: serverNow,
        })
        .onConflict('booking_id')
        .ignore();

      await trx('booking_status_history').insert({
        booking_id: bookingId,
        from_status: 'pending_payment',
        to_status: 'confirmed',
        reason: 'Thanh toán thành công qua callback HMAC',
        actor_type: 'payment_callback',
        actor_id: payload.paymentTransactionId,
        created_at: serverNow,
      });

      await trx('booking_payment_events').insert({
        booking_id: bookingId,
        booking_code: bookingCode,
        payment_event_id: payload.paymentEventId,
        payment_transaction_id: payload.paymentTransactionId,
        callback_status: 'succeeded',
        amount_vnd: payload.amountVnd,
        handling_outcome: 'confirmed',
        confirmed_at: new Date(payload.confirmedAtIso),
        received_at: serverNow,
      });

      return {
        accepted: true,
        alreadyProcessed: false,
        bookingRef: bookingCode,
        bookingStatus: 'confirmed',
        outcome: 'confirmed',
        refundRequired: false,
      };
    });
  }
}
