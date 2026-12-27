import { enqueueRefundJob } from './refund-jobs';
import type { Knex } from 'knex';
import type {
  BookingStatusDto,
  PaymentCallbackAck,
  PaymentCallbackPayload,
} from '@skycinema/contracts';
import {
  generateTicketCode,
  parseShowtimeSnapshot,
} from './bookings.repository.types';

export async function setPaymentTransactionRef(
  db: Knex,
  bookingId: string,
  txId: string,
): Promise<void> {
  await db('bookings')
    .where('id', bookingId)
    .update({
      payment_transaction_ref: txId,
      updated_at: db.raw('clock_timestamp()'),
    });
}

export async function countFailedPaymentEvents(
  db: Knex,
  bookingId: string,
): Promise<number> {
  const row = await db('booking_payment_events')
    .where('booking_id', bookingId)
    .whereIn('callback_status', ['failed', 'expired'])
    .count<{ count: string }>('* as count')
    .first();
  return Number(row?.count ?? 0);
}

export async function hasPaymentTransactionForBooking(
  db: Knex,
  bookingId: string,
  txId: string,
): Promise<boolean> {
  const bookingMatch = await db('bookings')
    .where('id', bookingId)
    .andWhere('payment_transaction_ref', txId)
    .first('id');
  if (bookingMatch) return true;

  const eventMatch = await db('booking_payment_events')
    .where('booking_id', bookingId)
    .andWhere('payment_transaction_id', txId)
    .first('id');
  return Boolean(eventMatch);
}

export async function handlePaymentCallbackAtomic(
  db: Knex,
  payload: PaymentCallbackPayload,
): Promise<PaymentCallbackAck['data']> {
  return db.transaction(async (trx) => {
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
    const serverNow = new Date(nowRes.rows[0]!.server_now);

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
    const preservesCancellationRefund =
      currentStatus === 'cancelled' &&
      ['pending', 'failed', 'refunded'].includes(String(booking.refund_status));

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
      if (!preservesCancellationRefund)
        await enqueueRefundJob(trx, {
          bookingId,
          paymentTransactionId: payload.paymentTransactionId,
          amountVnd: payload.amountVnd,
          reason: 'booking_expired',
        });
      if (!preservesCancellationRefund) {
        await trx('bookings').where('id', bookingId).update({
          refund_status: 'required',
          updated_at: serverNow,
        });
      }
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
      await trx('core_notification_outbox')
        .insert({
          idempotency_key: `payment_refund_required:${bookingId}:${payload.paymentEventId}`,
          template_key: 'payment_refund_required',
          recipient_email: String(booking.customer_email),
          reference_type: 'booking',
          reference_id: bookingId,
          payload: JSON.stringify({
            bookingCode,
            refundAmountVnd: payload.amountVnd,
            refundStatus: preservesCancellationRefund
              ? String(booking.refund_status)
              : 'required',
          }),
          status: 'pending',
        })
        .onConflict('idempotency_key')
        .ignore();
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
      await enqueueRefundJob(trx, {
        bookingId,
        paymentTransactionId: payload.paymentTransactionId,
        amountVnd: payload.amountVnd,
        reason: 'amount_mismatch',
      });
      if (!preservesCancellationRefund) {
        await trx('bookings').where('id', bookingId).update({
          refund_status: 'required',
          updated_at: serverNow,
        });
      }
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
      await trx('core_notification_outbox')
        .insert({
          idempotency_key: `payment_refund_required:${bookingId}:${payload.paymentEventId}`,
          template_key: 'payment_refund_required',
          recipient_email: String(booking.customer_email),
          reference_type: 'booking',
          reference_id: bookingId,
          payload: JSON.stringify({
            bookingCode,
            refundAmountVnd: payload.amountVnd,
            refundStatus: preservesCancellationRefund
              ? String(booking.refund_status)
              : 'required',
          }),
          status: 'pending',
        })
        .onConflict('idempotency_key')
        .ignore();
      return {
        accepted: true,
        alreadyProcessed: false,
        bookingRef: bookingCode,
        bookingStatus: currentStatus,
        outcome: 'amount_mismatch',
        refundRequired: true,
      };
    }

    // Succeeded within hold window & exact amount match -> issue one ticket per admission.
    await trx('bookings').where('id', bookingId).update({
      status: 'confirmed',
      confirmed_at: serverNow,
      payment_transaction_ref: payload.paymentTransactionId,
      updated_at: serverNow,
    });

    const bookingSeats = await trx('booking_seats')
      .where({ booking_id: bookingId })
      .orderBy('seat_code', 'asc')
      .select('id', 'seat_code', 'seat_count');
    const ticketRows = bookingSeats.flatMap((seat) =>
      Array.from({ length: Number(seat.seat_count) }, () => {
        const ticketCode = generateTicketCode();
        return {
          booking_id: bookingId,
          booking_seat_id: seat.id,
          ticket_code: ticketCode,
          qr_payload: JSON.stringify({ v: 1, ticketCode, bookingCode }),
          status: 'valid',
          issued_at: serverNow,
        };
      }),
    );
    if (ticketRows.length === 0)
      throw new Error('Confirmed booking has no seats');
    await trx('tickets').insert(ticketRows);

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

    const seatRows = bookingSeats;
    const comboRows = await trx('booking_combos')
      .where({ booking_id: bookingId })
      .select('combo_name', 'quantity');
    const snapshot = parseShowtimeSnapshot(booking.showtime_snapshot);
    const startsAtIso =
      snapshot?.startsAtIso ??
      (booking.showtime_starts_at
        ? new Date(booking.showtime_starts_at).toISOString()
        : serverNow.toISOString());
    await trx('core_notification_outbox')
      .insert({
        idempotency_key: `booking_ticket:v2:${bookingId}`,
        template_key: 'booking_ticket',
        recipient_email: String(booking.customer_email),
        reference_type: 'booking',
        reference_id: bookingId,
        payload: JSON.stringify({
          bookingCode,
          movieTitle:
            snapshot?.movieTitle ??
            String(booking.showtime_movie_title ?? 'Suất chiếu'),
          cinemaName:
            snapshot?.cinemaName ??
            String(booking.showtime_cinema_name ?? 'SkyCinema'),
          roomName:
            snapshot?.roomName ??
            String(booking.showtime_room_name ?? 'Phòng chiếu'),
          startsAtIso,
          seats: seatRows.map((s) => String(s.seat_code)),
          combos: comboRows.map((c) => ({
            name: String(c.combo_name),
            quantity: Number(c.quantity),
          })),
          totalVnd: Number(booking.total_vnd),
          qrContent: ticketRows[0]!.qr_payload,
          tickets: ticketRows.map((ticket) => ({
            ticketCode: ticket.ticket_code,
            seatCode: String(
              bookingSeats.find((seat) => seat.id === ticket.booking_seat_id)
                ?.seat_code ?? '',
            ),
            qrContent: ticket.qr_payload,
          })),
        }),
        status: 'pending',
      })
      .onConflict('idempotency_key')
      .ignore();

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
