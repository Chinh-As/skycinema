import type { Knex } from 'knex';
import { createHash, randomUUID } from 'node:crypto';
import {
  paymentRefundResponseSchema,
  type PaymentRefundRequest,
  type PaymentRefundResponse,
  type PaymentTransactionRequest,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import {
  SimulatorGatewayAdapter,
  type PaymentGatewayAdapter,
} from './gateway-adapter';
import { paymentRequestHash } from './security';
export class PaymentError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
interface PaymentRow {
  id: string;
  booking_ref: string;
  caller_service: string;
  idempotency_key: string;
  request_hash: string;
  amount_vnd: number;
  currency: 'VND';
  status: PaymentTransactionResponse['data']['status'];
  expires_at: Date | string;
}
export type PaymentService = ReturnType<typeof createPaymentService>;
export function createPaymentService(options: {
  database: Knex;
  frontendUrl: string;
  now?: () => Date;
  gateway?: PaymentGatewayAdapter;
  maxWebhookAttempts?: number;
}) {
  const now = options.now ?? (() => new Date());
  const gateway = options.gateway ?? new SimulatorGatewayAdapter();
  const maxWebhookAttempts = options.maxWebhookAttempts ?? 5;
  function dto(row: PaymentRow): PaymentTransactionResponse {
    const url = new URL('/payments', options.frontendUrl);
    url.searchParams.set('bookingRef', row.booking_ref);
    return {
      data: {
        paymentTransactionId: row.id,
        bookingRef: row.booking_ref,
        amountVnd: row.amount_vnd,
        currency: row.currency,
        status: row.status,
        checkoutUrl: url.toString(),
        expiresAtIso: new Date(row.expires_at).toISOString(),
      },
    };
  }
  async function refreshExpired(id: string, at: Date) {
    await options
      .database('payment_transactions')
      .where({ id, status: 'pending' })
      .where('expires_at', '<=', at)
      .update({ status: 'expired', completed_at: at, updated_at: at });
  }
  return {
    async get(id: string) {
      await refreshExpired(id, now());
      const row = await options
        .database<PaymentRow>('payment_transactions')
        .where({ id, caller_service: 'core' })
        .first();
      return row ? dto(row) : null;
    },
    async create(input: PaymentTransactionRequest) {
      const hash = paymentRequestHash(input),
        at = now();
      const previous = await options
        .database<PaymentRow>('payment_transactions')
        .where({
          caller_service: 'core',
          idempotency_key: input.idempotencyKey,
        })
        .first();
      if (previous) {
        if (previous.request_hash !== hash)
          throw new PaymentError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Mã yêu cầu đã được dùng với dữ liệu khác',
          );
        return { fresh: false, response: (await this.get(previous.id))! };
      }
      const expires = new Date(input.expiresAtIso);
      if (expires <= at || expires.getTime() > at.getTime() + 5 * 60000)
        throw new PaymentError(
          400,
          'INVALID_PAYMENT_EXPIRY',
          'Hạn thanh toán phải trong tương lai và không quá 5 phút',
        );
      const id = randomUUID();
      const inserted = await options
        .database('payment_transactions')
        .insert({
          id,
          booking_ref: input.bookingRef,
          caller_service: 'core',
          idempotency_key: input.idempotencyKey,
          request_hash: hash,
          amount_vnd: input.amountVnd,
          currency: input.currency,
          description: input.description,
          status: 'pending',
          expires_at: expires,
          created_at: at,
          updated_at: at,
        })
        .onConflict(['caller_service', 'idempotency_key'])
        .ignore()
        .returning('id');
      if (!inserted.length) {
        const existing = await options
          .database<PaymentRow>('payment_transactions')
          .where({
            caller_service: 'core',
            idempotency_key: input.idempotencyKey,
          })
          .first();
        if (!existing) throw Error('Missing idempotency row');
        if (existing.request_hash !== hash)
          throw new PaymentError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Mã yêu cầu đã được dùng với dữ liệu khác',
          );
        return { fresh: false, response: (await this.get(existing.id))! };
      }
      return { fresh: true, response: (await this.get(id))! };
    },

    async refund(params: {
      paymentId: string;
      callerService: string;
      idempotencyKey: string;
      input: PaymentRefundRequest;
      requestId?: string;
    }): Promise<{ fresh: boolean; response: PaymentRefundResponse }> {
      const at = now();
      const refundHash = createHash('sha256')
        .update(
          JSON.stringify({
            paymentId: params.paymentId,
            reason: params.input.reason,
            amountVnd: params.input.amountVnd ?? null,
          }),
        )
        .digest('hex');

      const existingByKey = await options
        .database('payment_refunds')
        .where({
          caller_service: params.callerService,
          idempotency_key: params.idempotencyKey,
        })
        .first<{
          id: string;
          payment_id: string;
          request_hash: string;
          amount_vnd: number;
          reason: PaymentRefundRequest['reason'];
          status: 'pending' | 'succeeded' | 'failed';
          completed_at: Date | string | null;
        }>();

      if (existingByKey) {
        if (
          existingByKey.request_hash !== refundHash ||
          existingByKey.payment_id !== params.paymentId
        ) {
          throw new PaymentError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Mã yêu cầu hoàn tiền đã được dùng với dữ liệu khác.',
          );
        }
        return {
          fresh: false,
          response: paymentRefundResponseSchema.parse({
            data: {
              refundId: existingByKey.id,
              paymentId: existingByKey.payment_id,
              amountVnd: existingByKey.amount_vnd,
              reason: existingByKey.reason,
              status: existingByKey.status,
              completedAtIso: existingByKey.completed_at
                ? new Date(existingByKey.completed_at).toISOString()
                : null,
            },
          }),
        };
      }

      const payment = await options
        .database<PaymentRow>('payment_transactions')
        .where({ id: params.paymentId, caller_service: 'core' })
        .first();
      if (!payment) {
        throw new PaymentError(
          404,
          'PAYMENT_NOT_FOUND',
          'Không tìm thấy giao dịch thanh toán.',
        );
      }
      if (payment.status !== 'succeeded') {
        throw new PaymentError(
          409,
          'PAYMENT_NOT_REFUNDABLE',
          'Chỉ có thể hoàn tiền cho giao dịch đã thanh toán thành công.',
        );
      }
      const amountVnd = params.input.amountVnd ?? payment.amount_vnd;
      if (amountVnd <= 0 || amountVnd > payment.amount_vnd) {
        throw new PaymentError(
          400,
          'INVALID_REFUND_AMOUNT',
          'Số tiền hoàn phải lớn hơn 0 và không vượt quá số tiền giao dịch.',
        );
      }

      const existingForPayment = await options
        .database('payment_refunds')
        .where({ payment_id: payment.id })
        .first<{ id: string }>();
      if (existingForPayment) {
        throw new PaymentError(
          409,
          'REFUND_ALREADY_EXISTS',
          'Giao dịch này đã được tạo yêu cầu hoàn tiền trước đó.',
        );
      }

      const refundId = randomUUID();
      const gatewayResult = await gateway.refundCharge({
        paymentId: payment.id,
        refundId,
        amountVnd,
        reason: params.input.reason,
      });
      const completedAt = now();
      const finalStatus = gatewayResult.status;

      await options.database.transaction(async (trx) => {
        await trx('payment_refunds').insert({
          id: refundId,
          payment_id: payment.id,
          caller_service: params.callerService,
          idempotency_key: params.idempotencyKey,
          request_hash: refundHash,
          amount_vnd: amountVnd,
          reason: params.input.reason,
          status: finalStatus,
          failure_code: gatewayResult.failureCode ?? null,
          completed_at: completedAt,
          created_at: at,
          updated_at: completedAt,
        });

        const webhookEventId = randomUUID();
        const webhookPayload = {
          paymentTransactionId: payment.id,
          refundId,
          bookingRef: payment.booking_ref,
          paymentEventId: webhookEventId,
          eventType: 'payment.refunded',
          status: finalStatus,
          amountVnd,
          reason: params.input.reason,
          confirmedAtIso: completedAt.toISOString(),
        };
        await trx('payment_webhook_events')
          .insert({
            id: webhookEventId,
            payment_id: payment.id,
            refund_id: refundId,
            event_type: 'payment.refunded',
            payload: webhookPayload,
            raw_body: JSON.stringify(webhookPayload),
            delivery_status: 'pending',
            attempt_count: 0,
            max_attempts: maxWebhookAttempts,
            next_attempt_at: completedAt,
            request_id:
              params.requestId && /^[0-9a-f-]{36}$/i.test(params.requestId)
                ? params.requestId
                : randomUUID(),
            created_at: completedAt,
            updated_at: completedAt,
          })
          .onConflict(['payment_id', 'event_type'])
          .ignore();
      });

      return {
        fresh: true,
        response: paymentRefundResponseSchema.parse({
          data: {
            refundId,
            paymentId: payment.id,
            amountVnd,
            reason: params.input.reason,
            status: finalStatus,
            completedAtIso: completedAt.toISOString(),
          },
        }),
      };
    },
  };
}
