import { randomUUID } from 'node:crypto';
import type {
  PaymentCallbackAck,
  PaymentCallbackPayload,
  SeatHoldSummary,
} from '@skycinema/contracts';
import { BookingsError } from '../../services/core/src/modules/bookings/bookings.errors';
import {
  HOLD_DURATION_MS,
  ONLINE_SALES_CUTOFF_MS,
  generateBookingCode,
  generateTicketCode,
  type BookingDetailRecord,
  type BookingShowtimeSnapshot,
  type BookingsRepository,
  type CreateBookingFromHoldInput,
  type CreateHoldInput,
  type CreateHoldResult,
  type HoldDetailRecord,
  type ReleaseHoldResult,
  type ShowtimeOccupancySnapshot,
  type UserBookingSummaryRecord,
  type UserBookingsListResult,
} from '../../services/core/src/modules/bookings/bookings.repository';
import {
  isSameActor,
  type BookingActor,
  type BookingRequestContext,
} from '../../services/core/src/modules/bookings/guest-session';

interface InMemoryHoldRecord {
  id: string;
  showtimeId: string;
  holderType: 'user' | 'guest';
  userId: string | null;
  guestSessionHash: string | null;
  status: 'active' | 'converted' | 'released' | 'expired';
  expiresAt: Date;
  createdAt: Date;
  items: Array<{
    seatId: string;
    seatCode: string;
    seatType: 'standard' | 'vip' | 'couple';
    seatCount: 1 | 2;
    unitPriceVnd: number;
    isActive: boolean;
  }>;
}

interface InMemoryBookedSeat {
  showtimeId: string;
  seatId: string;
  seatCode: string;
  bookingStatus: 'pending_payment' | 'confirmed';
  holdExpiresAt: Date;
  isActive: boolean;
}

export class InMemoryBookingsRepository implements BookingsRepository {
  private readonly holds = new Map<string, InMemoryHoldRecord>();
  private readonly bookings = new Map<string, BookingDetailRecord>();
  private readonly historicalShowtimes = new Map<
    string,
    BookingShowtimeSnapshot
  >();
  private readonly bookingTxIds = new Map<string, Set<string>>();
  private readonly bookingRefundIds = new Map<string, string>();
  private readonly paymentEvents = new Map<
    string,
    {
      bookingId: string | null;
      bookingCode: string;
      callbackStatus: 'succeeded' | 'failed' | 'expired';
      outcome: PaymentCallbackAck['data']['outcome'];
    }
  >();
  private readonly bookedSeats: InMemoryBookedSeat[] = [];
  private mutexTail: Promise<void> = Promise.resolve();
  private readonly nowProvider: () => Date;

  constructor(options?: {
    soldSeats?: Array<{ showtimeId: string; seatId: string; seatCode: string }>;
    nowProvider?: () => Date;
  }) {
    this.nowProvider = options?.nowProvider ?? (() => new Date());
    if (options?.soldSeats) {
      const future = new Date(Date.now() + 86_400_000);
      for (const s of options.soldSeats) {
        this.bookedSeats.push({
          showtimeId: s.showtimeId,
          seatId: s.seatId,
          seatCode: s.seatCode,
          bookingStatus: 'confirmed',
          holdExpiresAt: future,
          isActive: true,
        });
      }
    }
  }

  private async runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.mutexTail;
    let releaseNext!: () => void;
    this.mutexTail = new Promise<void>((resolve) => {
      releaseNext = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      releaseNext();
    }
  }

  private lazyExpire(showtimeId: string, now: Date): void {
    for (const hold of this.holds.values()) {
      if (
        hold.showtimeId === showtimeId &&
        hold.status === 'active' &&
        hold.expiresAt.getTime() <= now.getTime()
      ) {
        hold.status = 'expired';
        for (const item of hold.items) {
          item.isActive = false;
        }
      }
    }
  }

  expireHoldForTest(holdId: string): void {
    const hold = this.holds.get(holdId);
    if (!hold) {
      throw new Error(`Hold ${holdId} not found in memory`);
    }
    const now = this.nowProvider();
    hold.createdAt = new Date(now.getTime() - 6 * 60_000);
    hold.expiresAt = new Date(now.getTime() - 1000);
  }

  markHoldConvertedForTest(holdId: string): void {
    const hold = this.holds.get(holdId);
    if (!hold) throw new Error(`Hold ${holdId} not found`);
    hold.status = 'converted';
    for (const item of hold.items) {
      item.isActive = false;
    }
  }

  expireBookingForTest(bookingId: string): void {
    const booking = this.bookings.get(bookingId);
    if (!booking) throw new Error(`Booking ${bookingId} not found`);
    const now = this.nowProvider();
    booking.status = 'expired';
    booking.expiredAt = now;
    booking.holdExpiresAt = new Date(now.getTime() - 1000);
    for (const bs of this.bookedSeats) {
      if (
        bs.showtimeId === booking.showtimeId &&
        booking.seats.some((s) => s.seatId === bs.seatId)
      ) {
        bs.isActive = false;
      }
    }
  }

  backdateBookingHoldExpiryForTest(bookingId: string): void {
    const booking = this.bookings.get(bookingId);
    if (!booking) throw new Error(`Booking ${bookingId} not found`);
    booking.holdExpiresAt = new Date(this.nowProvider().getTime() - 1000);
  }

  cancelBookingForTest(bookingId: string): void {
    const booking = this.bookings.get(bookingId);
    if (!booking) throw new Error(`Booking ${bookingId} not found`);
    const now = this.nowProvider();
    booking.status = 'cancelled';
    booking.cancelledAt = now;
    for (const bs of this.bookedSeats) {
      if (
        bs.showtimeId === booking.showtimeId &&
        booking.seats.some((s) => s.seatId === bs.seatId)
      ) {
        bs.isActive = false;
      }
    }
  }

  clearBookingShowtimeSnapshotForTest(
    bookingId: string,
    historicalFallback?: BookingShowtimeSnapshot,
  ): void {
    const booking = this.bookings.get(bookingId);
    if (!booking) throw new Error(`Booking ${bookingId} not found`);
    if (historicalFallback) {
      this.historicalShowtimes.set(booking.showtimeId, {
        ...historicalFallback,
      });
    }
    booking.showtimeSnapshot = null;
  }

  async findHistoricalShowtimeSnapshot(
    showtimeId: string,
  ): Promise<BookingShowtimeSnapshot | null> {
    const found = this.historicalShowtimes.get(showtimeId);
    return found ? { ...found } : null;
  }

  countActiveItems(showtimeId: string, seatId: string): number {
    let count = 0;
    for (const hold of this.holds.values()) {
      if (hold.showtimeId !== showtimeId || hold.status !== 'active') continue;
      for (const item of hold.items) {
        if (item.isActive && item.seatId === seatId) {
          count += 1;
        }
      }
    }
    return count;
  }

  async getActiveOccupanciesForShowtime(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeOccupancySnapshot> {
    const serverNow = this.nowProvider();
    const soldSeatIds = new Set<string>();
    const heldByOtherSeatIds = new Set<string>();

    for (const bs of this.bookedSeats) {
      if (bs.showtimeId !== showtimeId || !bs.isActive) continue;
      if (bs.bookingStatus === 'confirmed') {
        soldSeatIds.add(bs.seatId);
      } else if (bs.holdExpiresAt.getTime() > serverNow.getTime()) {
        heldByOtherSeatIds.add(bs.seatId);
      }
    }

    let activeHold: SeatHoldSummary | null = null;
    for (const hold of this.holds.values()) {
      if (
        hold.showtimeId !== showtimeId ||
        hold.status !== 'active' ||
        hold.expiresAt.getTime() <= serverNow.getTime()
      ) {
        continue;
      }

      const isMine =
        actor !== null &&
        isSameActor(actor, {
          holderType: hold.holderType,
          userId: hold.userId,
          guestSessionHash: hold.guestSessionHash,
        });

      const activeItems = hold.items.filter((i) => i.isActive);
      if (isMine) {
        activeHold = {
          holdId: hold.id,
          showtimeId,
          seatIds: activeItems.map((i) => i.seatId),
          expiresAtIso: hold.expiresAt.toISOString(),
          subtotalVnd: activeItems.reduce((s, i) => s + i.unitPriceVnd, 0),
        };
      } else {
        for (const item of activeItems) {
          heldByOtherSeatIds.add(item.seatId);
        }
      }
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
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const cutoffMs = input.startsAt.getTime() - ONLINE_SALES_CUTOFF_MS;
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

      this.lazyExpire(input.showtimeId, serverNow);

      const sortedSeats = [...input.seats].sort((a, b) =>
        a.id.localeCompare(b.id),
      );
      const requestedIds = new Set(sortedSeats.map((s) => s.id));

      // Snapshot previous active holds of same actor so rollback restores them on 409
      const actorActiveHolds: InMemoryHoldRecord[] = [];
      for (const hold of this.holds.values()) {
        if (hold.showtimeId !== input.showtimeId || hold.status !== 'active') {
          continue;
        }
        const isMine = isSameActor(input.actor, {
          holderType: hold.holderType,
          userId: hold.userId,
          guestSessionHash: hold.guestSessionHash,
        });
        if (isMine) {
          actorActiveHolds.push(hold);
        }
      }

      const conflictMap = new Map<string, string>();
      for (const bs of this.bookedSeats) {
        if (
          bs.showtimeId === input.showtimeId &&
          bs.isActive &&
          requestedIds.has(bs.seatId)
        ) {
          conflictMap.set(bs.seatId, bs.seatCode);
        }
      }

      for (const hold of this.holds.values()) {
        if (hold.showtimeId !== input.showtimeId || hold.status !== 'active') {
          continue;
        }
        if (actorActiveHolds.some((h) => h.id === hold.id)) {
          continue;
        }
        for (const item of hold.items) {
          if (item.isActive && requestedIds.has(item.seatId)) {
            conflictMap.set(item.seatId, item.seatCode);
          }
        }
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

      for (const oldHold of actorActiveHolds) {
        oldHold.status = 'released';
        for (const item of oldHold.items) {
          item.isActive = false;
        }
      }

      const holdId = randomUUID();
      const record: InMemoryHoldRecord = {
        id: holdId,
        showtimeId: input.showtimeId,
        holderType: input.actor.holderType,
        userId: input.actor.holderType === 'user' ? input.actor.userId : null,
        guestSessionHash:
          input.actor.holderType === 'guest'
            ? input.actor.guestSessionHash
            : null,
        status: 'active',
        expiresAt,
        createdAt: serverNow,
        items: sortedSeats.map((s) => ({
          seatId: s.id,
          seatCode: s.code,
          seatType: s.type,
          seatCount: s.seatCount,
          unitPriceVnd: s.priceVnd,
          isActive: true,
        })),
      };
      this.holds.set(holdId, record);

      return {
        holdId,
        showtimeId: input.showtimeId,
        seatIds: sortedSeats.map((s) => s.id),
        seatCodes: sortedSeats.map((s) => s.code),
        expiresAt,
        serverNow,
        subtotalVnd: sortedSeats.reduce((sum, s) => sum + s.priceVnd, 0),
      };
    });
  }

  async releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseHoldResult> {
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const hold = this.holds.get(holdId);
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
          holderType: hold.holderType,
          userId: hold.userId,
          guestSessionHash: hold.guestSessionHash,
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
        return { released: true, holdId, status: hold.status };
      }

      const nextStatus: 'released' | 'expired' =
        hold.expiresAt.getTime() <= serverNow.getTime()
          ? 'expired'
          : 'released';
      hold.status = nextStatus;
      for (const item of hold.items) {
        item.isActive = false;
      }

      return { released: true, holdId, status: nextStatus };
    });
  }

  async getHoldById(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<HoldDetailRecord> {
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const hold = this.holds.get(holdId);
      if (!hold) {
        throw new BookingsError(
          404,
          'HOLD_NOT_FOUND',
          'Không tìm thấy phiên giữ ghế.',
        );
      }

      const matchesUser =
        context.auth !== null &&
        hold.holderType === 'user' &&
        hold.userId === context.auth.userId;
      const matchesGuest =
        context.guestSessionHash !== null &&
        hold.holderType === 'guest' &&
        hold.guestSessionHash === context.guestSessionHash;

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

      if (hold.status === 'released') {
        throw new BookingsError(
          409,
          'HOLD_EXPIRED',
          'Phiên giữ ghế đã được giải phóng. Vui lòng chọn lại ghế.',
        );
      }

      if (
        hold.status === 'expired' ||
        hold.expiresAt.getTime() <= serverNow.getTime()
      ) {
        if (hold.status === 'active') {
          hold.status = 'expired';
          for (const item of hold.items) {
            item.isActive = false;
          }
        }
        throw new BookingsError(
          409,
          'HOLD_EXPIRED',
          'Phiên giữ ghế đã hết hạn. Vui lòng quay lại chọn ghế mới.',
        );
      }

      const seats = hold.items
        .filter((i) => i.isActive)
        .sort((a, b) => a.seatCode.localeCompare(b.seatCode))
        .map((i) => ({
          seatId: i.seatId,
          seatCode: i.seatCode,
          seatType: i.seatType,
          seatCount: i.seatCount,
          unitPriceVnd: i.unitPriceVnd,
        }));

      return {
        holdId: hold.id,
        showtimeId: hold.showtimeId,
        seats,
        seatsSubtotalVnd: seats.reduce((s, item) => s + item.unitPriceVnd, 0),
        expiresAt: hold.expiresAt,
        serverNow,
      };
    });
  }

  async createBookingFromHold(
    input: CreateBookingFromHoldInput,
  ): Promise<BookingDetailRecord> {
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const hold = this.holds.get(input.holdId);
      if (!hold) {
        throw new BookingsError(
          404,
          'HOLD_NOT_FOUND',
          'Không tìm thấy phiên giữ ghế.',
        );
      }

      const matchesUser =
        input.context.auth !== null &&
        hold.holderType === 'user' &&
        hold.userId === input.context.auth.userId;
      const matchesGuest =
        input.context.guestSessionHash !== null &&
        hold.holderType === 'guest' &&
        hold.guestSessionHash === input.context.guestSessionHash;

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

      if (hold.status === 'released') {
        throw new BookingsError(
          409,
          'HOLD_EXPIRED',
          'Phiên giữ ghế đã được giải phóng. Vui lòng chọn lại ghế.',
        );
      }

      if (
        hold.status === 'expired' ||
        hold.expiresAt.getTime() <= serverNow.getTime()
      ) {
        if (hold.status === 'active') {
          hold.status = 'expired';
          for (const item of hold.items) {
            item.isActive = false;
          }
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

      const activeItems = hold.items
        .filter((i) => i.isActive)
        .sort((a, b) => a.seatCode.localeCompare(b.seatCode));

      if (activeItems.length === 0) {
        throw new BookingsError(
          409,
          'HOLD_EXPIRED',
          'Không còn ghế hiệu lực trong phiên giữ ghế này.',
        );
      }

      const seats = activeItems.map((i) => ({
        seatId: i.seatId,
        seatCode: i.seatCode,
        seatType: i.seatType,
        seatCount: i.seatCount,
        unitPriceVnd: i.unitPriceVnd,
      }));
      const seatsSubtotalVnd = seats.reduce(
        (sum, s) => sum + s.unitPriceVnd,
        0,
      );
      const combos = input.combos.map((c) => ({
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

      const finalUserId = input.context.auth?.userId ?? hold.userId;
      const finalGuestSessionHash = finalUserId
        ? null
        : (input.context.guestSessionHash ?? hold.guestSessionHash);

      hold.status = 'converted';
      for (const item of hold.items) {
        item.isActive = false;
      }

      const bookingId = randomUUID();
      const bookingCode = generateBookingCode(serverNow);
      const actorType = finalUserId ? 'user' : 'guest';
      const reason = 'Khởi tạo đơn đặt chỗ từ phiên giữ ghế';

      for (const seat of seats) {
        this.bookedSeats.push({
          showtimeId: hold.showtimeId,
          seatId: seat.seatId,
          seatCode: seat.seatCode,
          bookingStatus: 'pending_payment',
          holdExpiresAt: hold.expiresAt,
          isActive: true,
        });
      }

      const record: BookingDetailRecord = {
        id: bookingId,
        bookingCode,
        showtimeId: hold.showtimeId,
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
        holdExpiresAt: hold.expiresAt,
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

      this.bookings.set(bookingId, record);
      return {
        ...record,
        seats: record.seats.map((s) => ({ ...s })),
        combos: record.combos.map((c) => ({ ...c })),
        statusHistory: record.statusHistory.map((h) => ({ ...h })),
      };
    });
  }

  private cloneDetail(
    record: BookingDetailRecord,
    serverNow: Date,
  ): BookingDetailRecord {
    return {
      ...record,
      showtimeSnapshot: record.showtimeSnapshot
        ? { ...record.showtimeSnapshot }
        : null,
      serverNow,
      seats: record.seats.map((s) => ({ ...s })),
      combos: record.combos.map((c) => ({ ...c })),
      ticket: record.ticket ? { ...record.ticket } : null,
      statusHistory: record.statusHistory.map((h) => ({ ...h })),
    };
  }

  async findBookingByIdOrCode(
    idOrCode: string,
  ): Promise<BookingDetailRecord | null> {
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const normalized = idOrCode.trim();
      let found: BookingDetailRecord | undefined =
        this.bookings.get(normalized);
      if (!found) {
        const upper = normalized.toUpperCase();
        for (const candidate of this.bookings.values()) {
          if (candidate.bookingCode.toUpperCase() === upper) {
            found = candidate;
            break;
          }
        }
      }
      if (!found) return null;

      if (
        found.status === 'pending_payment' &&
        found.holdExpiresAt.getTime() <= serverNow.getTime()
      ) {
        found.status = 'expired';
        found.expiredAt = serverNow;
        found.statusHistory.push({
          fromStatus: 'pending_payment',
          toStatus: 'expired',
          reason: 'Hết hạn giữ ghế trước khi thanh toán hoàn tất',
          actorType: 'system',
          createdAtIso: serverNow.toISOString(),
        });
        for (const bs of this.bookedSeats) {
          if (
            bs.showtimeId === found.showtimeId &&
            found.seats.some((s) => s.seatId === bs.seatId)
          ) {
            bs.isActive = false;
          }
        }
      }

      return this.cloneDetail(found, serverNow);
    });
  }

  async lookupBookingByCodeAndEmail(
    bookingCode: string,
    email: string,
  ): Promise<BookingDetailRecord | null> {
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const targetCode = bookingCode.trim().toUpperCase();
      const targetEmail = email.trim().toLowerCase();
      for (const candidate of this.bookings.values()) {
        if (
          candidate.bookingCode.toUpperCase() === targetCode &&
          candidate.customerEmail.trim().toLowerCase() === targetEmail
        ) {
          if (
            candidate.status === 'pending_payment' &&
            candidate.holdExpiresAt.getTime() <= serverNow.getTime()
          ) {
            candidate.status = 'expired';
            candidate.expiredAt = serverNow;
            candidate.statusHistory.push({
              fromStatus: 'pending_payment',
              toStatus: 'expired',
              reason: 'Hết hạn giữ ghế trước khi thanh toán hoàn tất',
              actorType: 'system',
              createdAtIso: serverNow.toISOString(),
            });
            for (const bs of this.bookedSeats) {
              if (
                bs.showtimeId === candidate.showtimeId &&
                candidate.seats.some((s) => s.seatId === bs.seatId)
              ) {
                bs.isActive = false;
              }
            }
          }
          return this.cloneDetail(candidate, serverNow);
        }
      }
      return null;
    });
  }

  async listBookingsByUserId(
    userId: string,
    options?: { limit?: number },
  ): Promise<UserBookingsListResult> {
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const safeLimit = Math.max(
        1,
        Math.min(200, Math.trunc(options?.limit ?? 200)),
      );
      const owned = Array.from(this.bookings.values()).filter(
        (booking) => booking.userId === userId,
      );

      for (const found of owned) {
        if (
          found.status === 'pending_payment' &&
          found.holdExpiresAt.getTime() <= serverNow.getTime()
        ) {
          found.status = 'expired';
          found.expiredAt = serverNow;
          found.statusHistory.push({
            fromStatus: 'pending_payment',
            toStatus: 'expired',
            reason: 'Hết hạn giữ ghế trước khi thanh toán hoàn tất',
            actorType: 'system',
            createdAtIso: serverNow.toISOString(),
          });
          for (const bs of this.bookedSeats) {
            if (
              bs.showtimeId === found.showtimeId &&
              found.seats.some((s) => s.seatId === bs.seatId)
            ) {
              bs.isActive = false;
            }
          }
        }
      }

      owned.sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.id.localeCompare(a.id),
      );

      const bookings: UserBookingSummaryRecord[] = owned
        .slice(0, safeLimit)
        .map((booking) => ({
          id: booking.id,
          bookingCode: booking.bookingCode,
          showtimeId: booking.showtimeId,
          showtimeSnapshot: booking.showtimeSnapshot
            ? { ...booking.showtimeSnapshot }
            : null,
          status: booking.status,
          totalVnd: booking.totalVnd,
          holdExpiresAt: new Date(booking.holdExpiresAt.getTime()),
          createdAt: new Date(booking.createdAt.getTime()),
          refundStatus: booking.refundStatus ?? 'none',
          refundAmountVnd:
            booking.refundAmountVnd ??
            (booking.refundStatus && booking.refundStatus !== 'none'
              ? booking.totalVnd
              : 0),
          seats: booking.seats.map((seat) => ({
            seatCode: seat.seatCode,
            seatType: seat.seatType,
            seatCount: seat.seatCount,
            unitPriceVnd: seat.unitPriceVnd,
          })),
        }));

      return { bookings, serverNow };
    });
  }

  async setPaymentTransactionRef(
    bookingId: string,
    txId: string,
  ): Promise<void> {
    return this.runSerialized(async () => {
      const booking = this.bookings.get(bookingId);
      if (booking) {
        booking.paymentTransactionRef = txId;
      }
      const set = this.bookingTxIds.get(bookingId) ?? new Set<string>();
      set.add(txId);
      this.bookingTxIds.set(bookingId, set);
    });
  }

  async countFailedPaymentEvents(bookingId: string): Promise<number> {
    let count = 0;
    for (const evt of this.paymentEvents.values()) {
      if (
        evt.bookingId === bookingId &&
        (evt.callbackStatus === 'failed' || evt.callbackStatus === 'expired')
      ) {
        count += 1;
      }
    }
    return count;
  }

  async hasPaymentTransactionForBooking(
    bookingId: string,
    txId: string,
  ): Promise<boolean> {
    const booking = this.bookings.get(bookingId);
    if (booking?.paymentTransactionRef === txId) return true;
    return this.bookingTxIds.get(bookingId)?.has(txId) ?? false;
  }

  async handlePaymentCallbackAtomic(
    payload: PaymentCallbackPayload,
  ): Promise<PaymentCallbackAck['data']> {
    return this.runSerialized(async () => {
      const serverNow = this.nowProvider();
      const existing = this.paymentEvents.get(payload.paymentEventId);
      if (existing) {
        const current = existing.bookingId
          ? this.bookings.get(existing.bookingId)
          : undefined;
        return {
          accepted: true,
          alreadyProcessed: true,
          bookingRef: existing.bookingCode,
          bookingStatus: current?.status ?? 'unknown',
          outcome: existing.outcome,
          refundRequired:
            existing.outcome === 'late_payment_refund_required' ||
            existing.outcome === 'amount_mismatch',
        };
      }

      let booking: BookingDetailRecord | undefined;
      const upperRef = payload.bookingRef.toUpperCase();
      for (const candidate of this.bookings.values()) {
        if (candidate.bookingCode.toUpperCase() === upperRef) {
          booking = candidate;
          break;
        }
      }

      if (!booking) {
        this.paymentEvents.set(payload.paymentEventId, {
          bookingId: null,
          bookingCode: payload.bookingRef,
          callbackStatus: payload.status,
          outcome: 'booking_not_found',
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

      const txSet = this.bookingTxIds.get(booking.id) ?? new Set<string>();
      txSet.add(payload.paymentTransactionId);
      this.bookingTxIds.set(booking.id, txSet);

      if (
        booking.status === 'pending_payment' &&
        booking.holdExpiresAt.getTime() <= serverNow.getTime()
      ) {
        booking.status = 'expired';
        booking.expiredAt = serverNow;
        booking.statusHistory.push({
          fromStatus: 'pending_payment',
          toStatus: 'expired',
          reason: 'Hết hạn giữ ghế trước khi nhận callback thanh toán',
          actorType: 'system',
          createdAtIso: serverNow.toISOString(),
        });
        for (const bs of this.bookedSeats) {
          if (
            bs.showtimeId === booking.showtimeId &&
            booking.seats.some((s) => s.seatId === bs.seatId)
          ) {
            bs.isActive = false;
          }
        }
      }

      if (payload.status === 'failed' || payload.status === 'expired') {
        this.paymentEvents.set(payload.paymentEventId, {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          callbackStatus: payload.status,
          outcome: 'failed_expired_or_cancelled',
        });
        return {
          accepted: true,
          alreadyProcessed: false,
          bookingRef: booking.bookingCode,
          bookingStatus: booking.status,
          outcome: 'failed_expired_or_cancelled',
          refundRequired: false,
        };
      }

      if (booking.status !== 'pending_payment') {
        this.paymentEvents.set(payload.paymentEventId, {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          callbackStatus: 'succeeded',
          outcome: 'late_payment_refund_required',
        });
        return {
          accepted: true,
          alreadyProcessed: false,
          bookingRef: booking.bookingCode,
          bookingStatus: booking.status,
          outcome: 'late_payment_refund_required',
          refundRequired: true,
        };
      }

      if (payload.amountVnd !== booking.totalVnd) {
        this.paymentEvents.set(payload.paymentEventId, {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          callbackStatus: 'succeeded',
          outcome: 'amount_mismatch',
        });
        return {
          accepted: true,
          alreadyProcessed: false,
          bookingRef: booking.bookingCode,
          bookingStatus: booking.status,
          outcome: 'amount_mismatch',
          refundRequired: true,
        };
      }

      booking.status = 'confirmed';
      booking.confirmedAt = serverNow;
      booking.paymentTransactionRef = payload.paymentTransactionId;
      if (!booking.ticket) {
        const ticketCode = generateTicketCode();
        booking.ticket = {
          ticketCode,
          qrPayload: JSON.stringify({
            v: 1,
            ticketCode,
            bookingCode: booking.bookingCode,
          }),
          status: 'valid',
          issuedAtIso: serverNow.toISOString(),
        };
      }
      for (const bs of this.bookedSeats) {
        if (
          bs.showtimeId === booking.showtimeId &&
          booking.seats.some((s) => s.seatId === bs.seatId)
        ) {
          bs.bookingStatus = 'confirmed';
          bs.isActive = true;
        }
      }
      booking.statusHistory.push({
        fromStatus: 'pending_payment',
        toStatus: 'confirmed',
        reason: 'Thanh toán thành công qua callback HMAC',
        actorType: 'payment_callback',
        createdAtIso: serverNow.toISOString(),
      });

      this.paymentEvents.set(payload.paymentEventId, {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        callbackStatus: 'succeeded',
        outcome: 'confirmed',
      });

      return {
        accepted: true,
        alreadyProcessed: false,
        bookingRef: booking.bookingCode,
        bookingStatus: 'confirmed',
        outcome: 'confirmed',
        refundRequired: false,
      };
    });
  }

  async updateBookingRefundProjection(input: {
    bookingId: string;
    refundId: string | null;
    refundStatus: 'pending' | 'failed' | 'refunded';
  }): Promise<void> {
    return this.runSerialized(async () => {
      const booking = this.bookings.get(input.bookingId);
      if (!booking) {
        throw new BookingsError(
          404,
          'BOOKING_NOT_FOUND',
          'Không tìm thấy đơn đặt chỗ.',
        );
      }
      const existingRefundId = this.bookingRefundIds.get(input.bookingId);
      if (
        existingRefundId &&
        input.refundId &&
        existingRefundId !== input.refundId
      ) {
        throw new BookingsError(
          409,
          'REFUND_CONFLICT',
          'Mã hoàn tiền không khớp đơn đặt chỗ.',
        );
      }
      if (
        booking.refundStatus === 'refunded' &&
        input.refundStatus !== 'refunded'
      ) {
        return;
      }
      if (input.refundId) {
        this.bookingRefundIds.set(input.bookingId, input.refundId);
      }
      booking.refundStatus = input.refundStatus;
      booking.refundAmountVnd = booking.totalVnd;
    });
  }
}
