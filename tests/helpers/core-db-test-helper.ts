import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import knexFactory from 'knex';
import type { SeatHoldSummary } from '@skycinema/contracts';
import { BookingsError } from '../../services/core/src/modules/bookings/bookings.errors';
import {
  HOLD_DURATION_MS,
  ONLINE_SALES_CUTOFF_MS,
  type BookingsRepository,
  type CreateHoldInput,
  type CreateHoldResult,
  type ReleaseHoldResult,
  type ShowtimeOccupancySnapshot,
} from '../../services/core/src/modules/bookings/bookings.repository';
import {
  isSameActor,
  type BookingActor,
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
}

export async function createPgTestDb(connectionUrl: string): Promise<Knex> {
  const db = knexFactory({
    client: 'pg',
    connection: connectionUrl,
    pool: { min: 0, max: 5 },
    migrations: {
      directory: 'services/core/migrations',
      extension: 'cjs',
    },
    seeds: {
      directory: 'services/core/seeds',
      extension: 'cjs',
    },
  });

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.raw('SELECT 1'),
      new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(
          () => reject(new Error('DB connection timeout')),
          5000,
        );
      }),
    ]);
    await db.migrate.latest();
    return db;
  } catch (err) {
    await db.destroy().catch(() => undefined);
    throw err;
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

export async function expireHoldForTestInPg(
  db: Knex,
  holdId: string,
): Promise<void> {
  await db.raw(
    `UPDATE seat_holds
     SET created_at = NOW() - interval '6 minutes',
         expires_at = NOW() - interval '1 second',
         updated_at = NOW()
     WHERE id = ?`,
    [holdId],
  );
}
