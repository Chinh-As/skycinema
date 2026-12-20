import type { Knex } from 'knex';
import type { SeatEventBus } from './seat-stream';

export interface HoldReaperResult {
  expiredHolds: number;
  expiredBookings: number;
}

export interface HoldReaperHandle {
  stop: () => Promise<void>;
}

/**
 * Transitions overdue active `seat_holds` and `pending_payment` `bookings` to
 * `expired` inside a single short transaction using `FOR UPDATE SKIP LOCKED`,
 * releasing seats and broadcasting `seat_events` deltas.
 */
export async function reapExpiredHoldsAndBookings(options: {
  database: Knex;
  seatEventBus?: SeatEventBus;
  batchSize?: number;
}): Promise<HoldReaperResult> {
  const batchSize = options.batchSize ?? 50;
  const releasedByShowtime = new Map<string, Set<string>>();

  const result = await options.database.transaction(async (trx) => {
    const nowRes = await trx.raw<{ rows: Array<{ server_now: Date }> }>(
      'SELECT clock_timestamp() AS server_now',
    );
    const serverNow = new Date(nowRes.rows[0]?.server_now ?? Date.now());

    // 1. Expire overdue active seat holds
    const holdsRes = await trx.raw<{
      rows: Array<{ id: string; showtime_id: string }>;
    }>(
      `
      SELECT id, showtime_id
      FROM seat_holds
      WHERE status = 'active' AND expires_at <= ?
      ORDER BY expires_at ASC
      LIMIT ?
      FOR UPDATE SKIP LOCKED
      `,
      [serverNow, batchSize],
    );

    if (holdsRes.rows.length > 0) {
      const holdIds = holdsRes.rows.map((h) => h.id);
      await trx('seat_holds')
        .whereIn('id', holdIds)
        .update({ status: 'expired', updated_at: serverNow });
      const items = await trx('seat_hold_items')
        .whereIn('hold_id', holdIds)
        .andWhere('is_active', true)
        .update({ is_active: false })
        .returning(['showtime_id', 'seat_id']);
      for (const item of items) {
        const key = String(item.showtime_id);
        const set = releasedByShowtime.get(key) ?? new Set<string>();
        set.add(String(item.seat_id));
        releasedByShowtime.set(key, set);
      }
    }

    // 2. Expire overdue pending_payment bookings
    const bookingsRes = await trx.raw<{
      rows: Array<{ id: string; showtime_id: string }>;
    }>(
      `
      SELECT id, showtime_id
      FROM bookings
      WHERE status = 'pending_payment' AND hold_expires_at <= ?
      ORDER BY hold_expires_at ASC
      LIMIT ?
      FOR UPDATE SKIP LOCKED
      `,
      [serverNow, batchSize],
    );

    if (bookingsRes.rows.length > 0) {
      const bookingIds = bookingsRes.rows.map((b) => b.id);
      await trx('bookings').whereIn('id', bookingIds).update({
        status: 'expired',
        expired_at: serverNow,
        updated_at: serverNow,
      });
      const seats = await trx('booking_seats')
        .whereIn('booking_id', bookingIds)
        .andWhere('is_active', true)
        .update({ is_active: false })
        .returning(['showtime_id', 'seat_id']);
      for (const seat of seats) {
        const key = String(seat.showtime_id);
        const set = releasedByShowtime.get(key) ?? new Set<string>();
        set.add(String(seat.seat_id));
        releasedByShowtime.set(key, set);
      }
      await trx('booking_status_history').insert(
        bookingIds.map((bookingId) => ({
          booking_id: bookingId,
          from_status: 'pending_payment',
          to_status: 'expired',
          reason: 'Tự động hết hạn phiên giữ ghế (reaper worker)',
          actor_type: 'system',
          actor_id: null,
          created_at: serverNow,
        })),
      );
    }

    if (options.seatEventBus) {
      for (const [showtimeId, seatIds] of releasedByShowtime) {
        await options.seatEventBus.publish(
          {
            showtimeId,
            changedSeats: [...seatIds].map((seatId) => ({
              seatId,
              status: 'available',
            })),
            serverNowIso: serverNow.toISOString(),
          },
          trx,
        );
      }
    }

    return {
      expiredHolds: holdsRes.rows.length,
      expiredBookings: bookingsRes.rows.length,
    };
  });

  return result;
}

export function startHoldReaperWorker(options: {
  database: Knex;
  seatEventBus?: SeatEventBus;
  intervalMs?: number;
  onError?: (err: unknown) => void;
}): HoldReaperHandle {
  const intervalMs = options.intervalMs ?? 5000;
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let currentRun: Promise<void> | null = null;

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      currentRun = (async () => {
        try {
          await reapExpiredHoldsAndBookings({
            database: options.database,
            seatEventBus: options.seatEventBus,
          });
        } catch (err) {
          options.onError?.(err);
        } finally {
          currentRun = null;
          schedule();
        }
      })();
    }, intervalMs);
    timer.unref?.();
  };

  schedule();

  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (currentRun) await currentRun;
    },
  };
}
