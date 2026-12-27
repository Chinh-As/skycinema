import type { Knex } from 'knex';
import type { RefundCallbackPayload } from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';
import { enqueueRefundJob, enqueueRefundCompletedEmail } from './refund-jobs';

export type BookingRefundState = 'none' | 'pending' | 'failed' | 'refunded';

export interface BookingCancellationRecord {
  bookingId: string;
  bookingCode: string;
  bookingStatus: 'cancelled';
  refundStatus: BookingRefundState;
  refundAmountVnd: number;
  refundId: string | null;
  paymentTransactionRef: string | null;
  /** Set only when this call newly cancelled the booking and freed seats. */
  releasedSeats?: { showtimeId: string; seatIds: string[] };
}

type CancellationActor = {
  type: 'user' | 'guest' | 'staff' | 'admin';
  id: string;
};

export async function cancelBookingAtomic(
  database: Knex,
  input: {
    bookingId: string;
    showtimeStartsAt: Date;
    actor: CancellationActor;
    reason?: string;
  },
): Promise<BookingCancellationRecord> {
  return database.transaction(async (trx) => {
    const booking = await trx('bookings')
      .where({ id: input.bookingId })
      .forUpdate()
      .first<{
        id: string;
        booking_code: string;
        customer_email: string;
        status: string;
        total_vnd: number;
        payment_transaction_ref: string | null;
        cancellation_reason: string | null;
        refund_status: BookingRefundState | 'none' | 'required';
        refund_id: string | null;
      }>();
    if (!booking)
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt chỗ.',
      );

    const clockResult = (await trx.raw(
      'SELECT clock_timestamp() AS server_now',
    )) as { rows: Array<{ server_now: Date | string }> };
    const serverNowValue = clockResult.rows[0]?.server_now;
    if (!serverNowValue)
      throw new Error('PostgreSQL did not return server time');
    const serverNow = new Date(serverNowValue);

    if (booking.status === 'cancelled') {
      if (booking.refund_status === 'none') {
        return {
          bookingId: booking.id,
          bookingCode: booking.booking_code,
          bookingStatus: 'cancelled',
          refundStatus: 'none',
          refundAmountVnd: 0,
          refundId: null,
          paymentTransactionRef: booking.payment_transaction_ref,
        };
      }
      return {
        bookingId: booking.id,
        bookingCode: booking.booking_code,
        bookingStatus: 'cancelled',
        refundStatus:
          booking.refund_status === 'refunded' ||
          booking.refund_status === 'failed'
            ? booking.refund_status
            : 'pending',
        refundAmountVnd: Number(booking.total_vnd),
        refundId: booking.refund_id,
        paymentTransactionRef: booking.payment_transaction_ref,
      };
    }
    if (booking.status === 'pending_payment') {
      await trx('bookings').where({ id: booking.id }).update({
        status: 'cancelled',
        cancelled_at: serverNow,
        cancellation_reason: 'booking_cancelled',
        refund_status: 'none',
        updated_at: serverNow,
      });
      const activeSeats = (await trx('booking_seats')
        .where({ booking_id: booking.id, is_active: true })
        .update({ is_active: false }, ['showtime_id', 'seat_id'])) as Array<{
        showtime_id: string;
        seat_id: string;
      }>;
      await trx('booking_status_history').insert({
        booking_id: booking.id,
        from_status: 'pending_payment',
        to_status: 'cancelled',
        reason: input.reason ?? 'Khách hàng hủy đơn chưa thanh toán',
        actor_type: input.actor.type,
        actor_id: input.actor.id,
        created_at: serverNow,
      });
      return {
        bookingId: booking.id,
        bookingCode: booking.booking_code,
        bookingStatus: 'cancelled',
        refundStatus: 'none',
        refundAmountVnd: 0,
        refundId: null,
        paymentTransactionRef: booking.payment_transaction_ref,
        releasedSeats: activeSeats.length
          ? {
              showtimeId: String(activeSeats[0]!.showtime_id),
              seatIds: activeSeats.map((s) => String(s.seat_id)),
            }
          : undefined,
      };
    }
    if (booking.status !== 'confirmed') {
      throw new BookingsError(
        409,
        'CANCELLATION_NOT_ALLOWED',
        'Chỉ đơn chờ thanh toán hoặc đã thanh toán mới có thể hủy.',
      );
    }
    if (input.showtimeStartsAt.getTime() - serverNow.getTime() < 60 * 60_000) {
      throw new BookingsError(
        409,
        'CANCELLATION_CUTOFF',
        'Chỉ được hủy đơn trước giờ chiếu ít nhất 60 phút.',
      );
    }

    const checkIn = await trx('check_ins')
      .where({ booking_id: booking.id })
      .first('id');
    if (checkIn) {
      throw new BookingsError(
        409,
        'BOOKING_ALREADY_CHECKED_IN',
        'Đơn đã có vé check-in nên không thể hủy.',
      );
    }

    await trx('bookings').where({ id: booking.id }).update({
      status: 'cancelled',
      cancelled_at: serverNow,
      cancellation_reason: 'booking_cancelled',
      refund_status: 'pending',
      updated_at: serverNow,
    });
    const activeSeats = (await trx('booking_seats')
      .where({ booking_id: booking.id, is_active: true })
      .update({ is_active: false }, ['showtime_id', 'seat_id'])) as Array<{
      showtime_id: string;
      seat_id: string;
    }>;
    await trx('tickets')
      .where({ booking_id: booking.id, status: 'valid' })
      .update({ status: 'voided', voided_at: serverNow });
    await trx('booking_status_history').insert({
      booking_id: booking.id,
      from_status: 'confirmed',
      to_status: 'cancelled',
      reason: input.reason ?? 'Khách hàng yêu cầu hủy đơn đã thanh toán',
      actor_type: input.actor.type,
      actor_id: input.actor.id,
      created_at: serverNow,
    });
    await enqueueRefundJob(trx, {
      bookingId: booking.id,
      paymentTransactionId: booking.payment_transaction_ref,
      amountVnd: Number(booking.total_vnd),
      reason: 'booking_cancelled',
    });
    await trx('core_notification_outbox')
      .insert({
        idempotency_key: `booking_cancelled:${booking.id}`,
        template_key: 'booking_cancelled',
        recipient_email: String(booking.customer_email),
        reference_type: 'booking',
        reference_id: booking.id,
        payload: JSON.stringify({
          bookingCode: booking.booking_code,
          refundAmountVnd: Number(booking.total_vnd),
          refundStatus: 'pending',
        }),
        status: 'pending',
      })
      .onConflict('idempotency_key')
      .ignore();

    return {
      bookingId: booking.id,
      bookingCode: booking.booking_code,
      bookingStatus: 'cancelled',
      refundStatus: 'pending',
      refundAmountVnd: Number(booking.total_vnd),
      refundId: booking.refund_id,
      paymentTransactionRef: booking.payment_transaction_ref,
      releasedSeats: activeSeats.length
        ? {
            showtimeId: String(activeSeats[0]!.showtime_id),
            seatIds: activeSeats.map((s) => String(s.seat_id)),
          }
        : undefined,
    };
  });
}

export async function updateBookingRefundProjection(
  database: Knex,
  input: {
    bookingId: string;
    refundId: string | null;
    refundStatus: Exclude<BookingRefundState, 'none'>;
  },
): Promise<void> {
  await database.transaction(async (trx) => {
    const booking = await trx('bookings')
      .where({ id: input.bookingId })
      .forUpdate()
      .first<{
        refund_status: BookingRefundState | 'none' | 'required';
        refund_id: string | null;
      }>();
    if (!booking)
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt chỗ.',
      );
    if (
      booking.refund_id &&
      input.refundId &&
      booking.refund_id !== input.refundId
    ) {
      throw new BookingsError(
        409,
        'REFUND_CONFLICT',
        'Mã hoàn tiền không khớp đơn đặt chỗ.',
      );
    }
    if (
      booking.refund_status === 'refunded' &&
      input.refundStatus !== 'refunded'
    )
      return;
    await trx('bookings')
      .where({ id: input.bookingId })
      .update({
        refund_id: input.refundId ?? booking.refund_id,
        refund_status: input.refundStatus,
        refunded_at:
          input.refundStatus === 'refunded'
            ? trx.raw('clock_timestamp()')
            : null,
        updated_at: trx.raw('clock_timestamp()'),
      });
    if (input.refundStatus === 'refunded') {
      const job = await trx('core_refund_jobs')
        .where({ booking_id: input.bookingId })
        .first('amount_vnd');
      const amount =
        job?.amount_vnd ??
        (
          await trx('bookings')
            .where({ id: input.bookingId })
            .first('total_vnd')
        )?.total_vnd;
      await enqueueRefundCompletedEmail(trx, input.bookingId, Number(amount));
    }
  });
}

export async function handleRefundCallbackAtomic(
  database: Knex,
  payload: RefundCallbackPayload,
): Promise<{
  accepted: true;
  alreadyProcessed: boolean;
  bookingRef: string;
  refundId: string;
  refundStatus: Exclude<BookingRefundState, 'none'>;
}> {
  return database.transaction(async (trx) => {
    const booking = await trx('bookings')
      .where({ booking_code: payload.bookingRef })
      .forUpdate()
      .first<{
        id: string;
        booking_code: string;
        status: string;
        total_vnd: number;
        payment_transaction_ref: string | null;
        cancellation_reason: string | null;
        refund_status: BookingRefundState | 'none' | 'required';
        refund_id: string | null;
      }>();
    if (!booking)
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt chỗ của callback hoàn tiền.',
      );
    const paymentEvent = await trx('booking_payment_events')
      .where({
        booking_id: booking.id,
        payment_transaction_id: payload.paymentTransactionId,
      })
      .first<{
        amount_vnd: number;
        handling_outcome: string;
      }>();
    const matchesTx =
      booking.payment_transaction_ref === payload.paymentTransactionId ||
      Boolean(paymentEvent);
    if (!matchesTx) {
      throw new BookingsError(
        409,
        'REFUND_CONFLICT',
        'Callback hoàn tiền không khớp giao dịch của đơn đặt chỗ.',
      );
    }

    let matchesReasonState = false;
    switch (payload.reason) {
      case 'booking_cancelled':
        matchesReasonState =
          booking.status === 'cancelled' &&
          booking.cancellation_reason === 'booking_cancelled' &&
          Number(booking.total_vnd) === payload.amountVnd;
        break;
      case 'showtime_cancelled':
        matchesReasonState =
          booking.status === 'cancelled' &&
          booking.cancellation_reason === 'showtime_cancelled' &&
          Number(booking.total_vnd) === payload.amountVnd;
        break;
      case 'booking_expired':
        matchesReasonState =
          (booking.status === 'expired' || booking.refund_status !== 'none') &&
          (paymentEvent
            ? Number(paymentEvent.amount_vnd)
            : Number(booking.total_vnd)) === payload.amountVnd;
        break;
      case 'amount_mismatch':
        matchesReasonState =
          booking.refund_status !== 'none' &&
          (paymentEvent
            ? Number(paymentEvent.amount_vnd) === payload.amountVnd
            : payload.amountVnd > 0);
        break;
    }
    if (!matchesReasonState) {
      throw new BookingsError(
        409,
        'REFUND_CONFLICT',
        'Callback hoàn tiền không khớp trạng thái hoặc số tiền của đơn đặt chỗ.',
      );
    }
    if (booking.refund_id && booking.refund_id !== payload.refundId) {
      throw new BookingsError(
        409,
        'REFUND_CONFLICT',
        'Mã hoàn tiền callback không khớp đơn đặt chỗ.',
      );
    }

    const existing = await trx('booking_refund_events')
      .where({ payment_event_id: payload.paymentEventId })
      .first<{
        booking_id: string;
        refund_id: string;
        status: 'succeeded' | 'failed';
        amount_vnd: number;
      }>();
    if (existing) {
      if (
        existing.booking_id !== booking.id ||
        existing.refund_id !== payload.refundId ||
        existing.status !== payload.status ||
        Number(existing.amount_vnd) !== payload.amountVnd
      )
        throw new BookingsError(
          409,
          'REFUND_CONFLICT',
          'paymentEventId đã được dùng với dữ liệu khác.',
        );
      return {
        accepted: true,
        alreadyProcessed: true,
        bookingRef: booking.booking_code,
        refundId: payload.refundId,
        refundStatus:
          booking.refund_status === 'refunded'
            ? 'refunded'
            : booking.refund_status === 'failed'
              ? 'failed'
              : 'pending',
      };
    }

    await trx('booking_refund_events').insert({
      booking_id: booking.id,
      refund_id: payload.refundId,
      payment_event_id: payload.paymentEventId,
      status: payload.status,
      amount_vnd: payload.amountVnd,
      confirmed_at: new Date(payload.confirmedAtIso),
    });
    const refundStatus = payload.status === 'succeeded' ? 'refunded' : 'failed';
    if (booking.refund_status !== 'refunded') {
      await trx('bookings')
        .where({ id: booking.id })
        .update({
          refund_id: payload.refundId,
          refund_status: refundStatus,
          refunded_at:
            refundStatus === 'refunded'
              ? new Date(payload.confirmedAtIso)
              : null,
          updated_at: trx.raw('clock_timestamp()'),
        });
    }
    if (payload.status === 'succeeded')
      await enqueueRefundCompletedEmail(trx, booking.id, payload.amountVnd);
    return {
      accepted: true,
      alreadyProcessed: false,
      bookingRef: booking.booking_code,
      refundId: payload.refundId,
      refundStatus:
        booking.refund_status === 'refunded' ? 'refunded' : refundStatus,
    };
  });
}
