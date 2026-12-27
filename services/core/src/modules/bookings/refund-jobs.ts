import type { Knex } from 'knex';
import type { RefundReason } from '@skycinema/contracts';

/** Enqueue in the SAME transaction as cancellation or callback reconciliation. */
export async function enqueueRefundJob(
  trx: Knex.Transaction,
  input: {
    bookingId: string;
    paymentTransactionId: string | null;
    amountVnd: number;
    reason: RefundReason;
  },
) {
  if (!input.paymentTransactionId || input.amountVnd <= 0) return;
  await trx('core_refund_jobs')
    .insert({
      booking_id: input.bookingId,
      payment_transaction_id: input.paymentTransactionId,
      amount_vnd: input.amountVnd,
      reason: input.reason,
    })
    .onConflict('payment_transaction_id')
    .ignore();
}

export async function enqueueRefundCompletedEmail(
  trx: Knex.Transaction,
  bookingId: string,
  amountVnd: number,
) {
  const booking = await trx('bookings')
    .where({ id: bookingId })
    .first('booking_code', 'customer_email');
  if (!booking) return;
  await trx('core_notification_outbox')
    .insert({
      idempotency_key: `refund_completed:${bookingId}`,
      template_key: 'booking_cancelled',
      recipient_email: booking.customer_email,
      reference_type: 'booking',
      reference_id: bookingId,
      payload: JSON.stringify({
        bookingCode: booking.booking_code,
        refundAmountVnd: amountVnd,
        refundStatus: 'refunded',
        isRefundUpdate: true,
      }),
      status: 'pending',
    })
    .onConflict('idempotency_key')
    .ignore();
}
