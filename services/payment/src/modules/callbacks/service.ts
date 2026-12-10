import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
  paymentCallbackPayloadSchema,
  paymentCompletionResponseSchema,
  paymentCallbackEventResponseSchema,
} from '@skycinema/contracts';
import { PaymentError } from '../transactions/service';
export function createPaymentCompletionService(options: {
  database: Knex;
  maxAttempts: number;
  now?: () => Date;
  eventId?: () => string;
}) {
  const now = options.now ?? (() => new Date());
  return {
    async record(
      id: string,
      status: 'succeeded' | 'failed',
      requestId?: string,
    ) {
      const at = now();
      const result = await options.database.transaction(async (trx) => {
        const payment = await trx('payment_transactions')
          .where({ id, caller_service: 'core' })
          .forUpdate()
          .first();
        if (!payment)
          throw new PaymentError(
            404,
            'PAYMENT_NOT_FOUND',
            'Không tìm thấy giao dịch',
          );
        if (
          payment.status === 'pending' &&
          new Date(payment.expires_at) <= at
        ) {
          await trx('payment_transactions')
            .where({ id })
            .update({ status: 'expired', completed_at: at, updated_at: at });
          return { expired: true as const };
        }
        if (payment.status !== 'pending') {
          if (payment.status !== status)
            throw new PaymentError(
              409,
              'PAYMENT_ALREADY_FINAL',
              'Giao dịch đã kết thúc với kết quả khác',
            );
          const old = await trx('payment_webhook_events')
            .where({ payment_id: id, event_type: 'payment.' + status })
            .first();
          if (!old)
            throw new PaymentError(
              409,
              'PAYMENT_EVENT_MISSING',
              'Giao dịch mẫu/lịch sử chưa có event; không tự gửi lại',
            );
          return {
            expired: false as const,
            data: {
              paymentTransactionId: id,
              paymentEventId: old.id,
              status,
              deliveryStatus: old.delivery_status,
              alreadyRecorded: true,
            },
          };
        }
        const eventId = (options.eventId ?? randomUUID)();
        const payload = paymentCallbackPayloadSchema.parse({
          paymentTransactionId: id,
          bookingRef: payment.booking_ref,
          paymentEventId: eventId,
          status,
          amountVnd: payment.amount_vnd,
          confirmedAtIso: at.toISOString(),
        });
        const rawBody = JSON.stringify(payload);
        await trx('payment_transactions')
          .where({ id })
          .update({ status, completed_at: at, updated_at: at });
        await trx('payment_webhook_events').insert({
          id: eventId,
          payment_id: id,
          event_type: 'payment.' + status,
          payload,
          raw_body: rawBody,
          delivery_status: 'pending',
          attempt_count: 0,
          max_attempts: options.maxAttempts,
          next_attempt_at: at,
          request_id:
            requestId && /^[0-9a-f-]{36}$/i.test(requestId)
              ? requestId
              : randomUUID(),
          created_at: at,
          updated_at: at,
        });
        return {
          expired: false as const,
          data: {
            paymentTransactionId: id,
            paymentEventId: eventId,
            status,
            deliveryStatus: 'pending',
            alreadyRecorded: false,
          },
        };
      });
      if (result.expired)
        throw new PaymentError(
          409,
          'PAYMENT_EXPIRED',
          'Giao dịch đã hết hạn; không ghi nhận thành công giả lập muộn',
        );
      return paymentCompletionResponseSchema.parse({ data: result.data });
    },
    async getEvent(id: string) {
      const event = await options
        .database('payment_webhook_events')
        .where({ id })
        .first();
      if (!event) return null;
      const attempts = await options
        .database('payment_webhook_attempts')
        .where({ event_id: id })
        .orderBy('attempt_no');
      return paymentCallbackEventResponseSchema.parse({
        data: {
          id: event.id,
          paymentTransactionId: event.payment_id,
          deliveryStatus: event.delivery_status,
          attemptCount: event.attempt_count,
          maxAttempts: event.max_attempts,
          refundRequired: event.requires_refund,
          ack: event.ack_payload,
          lastErrorCode: event.last_error_code,
          nextAttemptAtIso: event.next_attempt_at
            ? new Date(event.next_attempt_at).toISOString()
            : null,
          deliveredAtIso: event.delivered_at
            ? new Date(event.delivered_at).toISOString()
            : null,
          attempts: attempts.map((a) => ({
            attemptNo: a.attempt_no,
            status: a.status,
            httpStatus: a.http_status,
            errorCode: a.error_code,
          })),
        },
      });
    },
  };
}
export type CompletionService = ReturnType<
  typeof createPaymentCompletionService
>;
