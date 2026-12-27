import type { Knex } from 'knex';
import type { AuthenticatedUser } from '../auth/types';
import { BookingsError } from './bookings.errors';
import { enqueueRefundJob } from './refund-jobs';
import type { SeatEventBus } from './seat-stream';

export async function cancelShowtimeForIncident(
  database: Knex,
  input: {
    showtimeId: string;
    reason: string;
    auth: AuthenticatedUser;
  },
  seatEventBus?: SeatEventBus,
) {
  if (!['admin', 'manager'].includes(input.auth.role))
    throw new BookingsError(
      403,
      'FORBIDDEN',
      'Chỉ quản trị viên hoặc quản lý rạp được hủy suất.',
    );
  const released = new Set<string>();
  const result = await database.transaction(async (trx) => {
    // All holds/checkouts/check-ins take a shared showtime lock BEFORE other locks.
    const showtime = await trx('showtimes as s')
      .join('rooms as r', 'r.id', 's.room_id')
      .where({ 's.id': input.showtimeId })
      .forUpdate('s')
      .select('s.*', 'r.cinema_id')
      .first();
    if (!showtime)
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        'Không tìm thấy suất chiếu.',
      );
    if (
      input.auth.role === 'manager' &&
      !input.auth.cinemaIds.includes(String(showtime.cinema_id))
    )
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không được quản lý suất của rạp này.',
      );
    if (showtime.status === 'completed')
      throw new BookingsError(
        409,
        'CANCELLATION_NOT_ALLOWED',
        'Không hủy suất đã xác nhận kết thúc.',
      );
    const alreadyCancelled = showtime.status === 'cancelled';
    const clock = await trx.raw<{ rows: { at: Date }[] }>(
      'SELECT clock_timestamp() AS at',
    );
    const at = clock.rows[0]!.at;
    let releasedHolds = 0;
    if (!alreadyCancelled) {
      await trx('showtimes').where({ id: input.showtimeId }).update({
        status: 'cancelled',
        cancellation_reason: input.reason,
        cancelled_by: input.auth.userId,
        cancellation_actor_role: input.auth.role,
        cancelled_at: at,
        updated_at: at,
      });
      const holds = await trx('seat_holds')
        .where({ showtime_id: input.showtimeId, status: 'active' })
        .orderBy('id')
        .forUpdate()
        .select('id');
      if (holds.length) {
        const ids = holds.map((h) => h.id);
        releasedHolds = ids.length;
        await trx('seat_holds')
          .whereIn('id', ids)
          .update({ status: 'released', updated_at: at });
        const items = await trx('seat_hold_items')
          .whereIn('hold_id', ids)
          .where({ is_active: true })
          .update({ is_active: false }, ['seat_id']);
        for (const item of items) released.add(String(item.seat_id));
      }
      const bookings = await trx('bookings')
        .where({ showtime_id: input.showtimeId })
        .whereIn('status', ['pending_payment', 'confirmed'])
        .orderBy('id')
        .forUpdate()
        .select('*');
      for (const booking of bookings) {
        const paid = booking.status === 'confirmed';
        const refundAmountVnd = paid ? Number(booking.total_vnd) : 0;
        const refundStatus = paid && refundAmountVnd > 0 ? 'pending' : 'none';
        await trx('bookings').where({ id: booking.id }).update({
          status: 'cancelled',
          cancelled_at: at,
          cancellation_reason: 'showtime_cancelled',
          refund_status: refundStatus,
          updated_at: at,
        });
        const seats = await trx('booking_seats')
          .where({ booking_id: booking.id, is_active: true })
          .update({ is_active: false }, ['seat_id']);
        for (const seat of seats) released.add(String(seat.seat_id));
        // Keep check-in history for audit, but invalidate BOTH unused and used tickets.
        await trx('tickets')
          .where({ booking_id: booking.id })
          .whereIn('status', ['valid', 'used'])
          .update({ status: 'voided', voided_at: at });
        await trx('booking_status_history').insert({
          booking_id: booking.id,
          from_status: booking.status,
          to_status: 'cancelled',
          reason: `Sự cố rạp: ${input.reason}`,
          actor_type: input.auth.role === 'admin' ? 'admin' : 'staff',
          actor_id: input.auth.userId,
          created_at: at,
        });
        if (paid)
          await enqueueRefundJob(trx, {
            bookingId: String(booking.id),
            paymentTransactionId: booking.payment_transaction_ref,
            amountVnd: refundAmountVnd,
            reason: 'showtime_cancelled',
          });
        await trx('core_notification_outbox')
          .insert({
            idempotency_key: `showtime_cancelled:${booking.id}`,
            template_key: 'booking_cancelled',
            recipient_email: booking.customer_email,
            reference_type: 'booking',
            reference_id: booking.id,
            payload: JSON.stringify({
              bookingCode: booking.booking_code,
              refundAmountVnd,
              refundStatus,
              reason: input.reason,
            }),
            status: 'pending',
          })
          .onConflict('idempotency_key')
          .ignore();
      }
    }
    const counts = await trx('bookings')
      .where({
        showtime_id: input.showtimeId,
        cancellation_reason: 'showtime_cancelled',
      })
      .count<{ count: string }[]>('* as count')
      .first();
    const jobs = await trx('core_refund_jobs as j')
      .join('bookings as b', 'b.id', 'j.booking_id')
      .where({
        'b.showtime_id': input.showtimeId,
        'j.reason': 'showtime_cancelled',
      })
      .count<{ count: string }[]>('* as count')
      .first();
    return {
      showtimeId: input.showtimeId,
      status: 'cancelled' as const,
      reason: alreadyCancelled
        ? String(showtime.cancellation_reason ?? 'Suất chiếu đã hủy.')
        : input.reason,
      cancelledAtIso: new Date(
        alreadyCancelled ? (showtime.cancelled_at ?? showtime.updated_at) : at,
      ).toISOString(),
      alreadyCancelled,
      cancelledBookings: Number(counts?.count ?? 0),
      releasedHolds,
      refundJobs: Number(jobs?.count ?? 0),
    };
  });
  // Cancellation is already durable; a WebSocket outage must not turn it into a failed request.
  if (!result.alreadyCancelled)
    await seatEventBus
      ?.publish({
        showtimeId: input.showtimeId,
        changedSeats: [...released].map((seatId) => ({
          seatId,
          status: 'unavailable' as const,
        })),
        serverNowIso: new Date().toISOString(),
      })
      .catch(() => undefined);
  return result;
}
