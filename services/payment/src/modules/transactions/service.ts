import { expirePending } from '../callbacks/outcome';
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
  gateway: 'simulator' | 'momo_sandbox';
  gateway_checkout_url: string | null;
}
export type PaymentService = ReturnType<typeof createPaymentService>;
export function createPaymentService(options: {
  database: Knex;
  frontendUrl: string;
  maxAttempts?: number;
  now?: () => Date;
  gateway?: PaymentGatewayAdapter;
  maxWebhookAttempts?: number;
  provider?: 'simulator' | 'momo_sandbox';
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
        gateway: row.gateway,
        gatewayCheckoutUrl: row.gateway_checkout_url ?? null,
        expiresAtIso: new Date(row.expires_at).toISOString(),
      },
    };
  }
  return {
    async get(id: string) {
      await options.database.transaction((trx) =>
        expirePending(trx, now(), options.maxAttempts ?? 5, id),
      );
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
      if (
        options.provider === 'momo_sandbox' &&
        (input.amountVnd < 1000 || input.amountVnd > 50_000_000)
      )
        throw new PaymentError(
          400,
          'INVALID_MOMO_AMOUNT',
          'MoMo Sandbox hỗ trợ số tiền từ 1.000 đến 50.000.000 đ.',
        );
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
          gateway: options.provider ?? 'simulator',
          gateway_phase: options.provider === 'momo_sandbox' ? 'init' : 'done',
          gateway_next_attempt_at:
            options.provider === 'momo_sandbox' ? at : null,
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

      const refund = await options.database.transaction(async (trx) => {
        const payment = await trx<PaymentRow>('payment_transactions')
          .where({ id: params.paymentId, caller_service: 'core' })
          .forUpdate()
          .first();
        if (!payment) {
          throw new PaymentError(
            404,
            'PAYMENT_NOT_FOUND',
            'Không tìm thấy giao dịch thanh toán.',
          );
        }
        const existing = await trx('payment_refunds')
          .where({
            caller_service: params.callerService,
            idempotency_key: params.idempotencyKey,
          })
          .forUpdate()
          .first<{
            id: string;
            payment_id: string;
            request_hash: string;
            amount_vnd: number;
            reason: PaymentRefundRequest['reason'];
            status: 'pending' | 'succeeded' | 'failed';
            completed_at: Date | string | null;
          }>();
        if (existing) {
          if (
            existing.payment_id !== params.paymentId ||
            Number(existing.amount_vnd) !==
              Number(params.input.amountVnd ?? payment.amount_vnd) ||
            existing.reason !== params.input.reason
          ) {
            throw new PaymentError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Mã yêu cầu hoàn tiền đã được dùng với dữ liệu khác.',
            );
          }
          return { payment, refund: existing, fresh: false };
        }
        if (payment.status !== 'succeeded') {
          throw new PaymentError(
            409,
            'PAYMENT_NOT_REFUNDABLE',
            'Chỉ có thể hoàn tiền cho giao dịch đã thanh toán thành công.',
          );
        }
        const existingForPayment = await trx('payment_refunds')
          .where({ payment_id: payment.id })
          .forUpdate()
          .first<{ id: string }>();
        if (existingForPayment) {
          throw new PaymentError(
            409,
            'REFUND_ALREADY_EXISTS',
            'Giao dịch này đã được tạo yêu cầu hoàn tiền trước đó.',
          );
        }
        const amountVnd = params.input.amountVnd ?? payment.amount_vnd;
        if (payment.gateway === 'momo_sandbox' && amountVnd < 1000)
          throw new PaymentError(
            400,
            'INVALID_MOMO_REFUND_AMOUNT',
            'MoMo yêu cầu số tiền hoàn tối thiểu 1.000 đ.',
          );
        if (amountVnd <= 0 || amountVnd > payment.amount_vnd) {
          throw new PaymentError(
            400,
            'INVALID_REFUND_AMOUNT',
            'Số tiền hoàn phải lớn hơn 0 và không vượt quá số tiền giao dịch.',
          );
        }
        const newRefund = {
          id: randomUUID(),
          payment_id: payment.id,
          caller_service: params.callerService,
          idempotency_key: params.idempotencyKey,
          request_hash: refundHash,
          amount_vnd: amountVnd,
          reason: params.input.reason,
          status: 'pending' as const,
          gateway_phase: payment.gateway === 'momo_sandbox' ? 'init' : 'done',
          gateway_next_attempt_at:
            payment.gateway === 'momo_sandbox' ? at : null,
          failure_code: null,
          completed_at: null,
          created_at: at,
          updated_at: at,
        };
        await trx('payment_refunds').insert(newRefund);
        return { payment, refund: newRefund, fresh: true };
      });

      const { payment, refund: stableRefund, fresh } = refund;
      if (payment.gateway === 'momo_sandbox') {
        return {
          fresh,
          response: paymentRefundResponseSchema.parse({
            data: {
              refundId: stableRefund.id,
              paymentId: payment.id,
              amountVnd: stableRefund.amount_vnd,
              reason: stableRefund.reason,
              status: stableRefund.status,
              completedAtIso: stableRefund.completed_at
                ? new Date(stableRefund.completed_at).toISOString()
                : null,
            },
          }),
        };
      }
      if (stableRefund.status === 'succeeded') {
        return {
          fresh: false,
          response: paymentRefundResponseSchema.parse({
            data: {
              refundId: stableRefund.id,
              paymentId: stableRefund.payment_id,
              amountVnd: stableRefund.amount_vnd,
              reason: stableRefund.reason,
              status: stableRefund.status,
              completedAtIso: stableRefund.completed_at
                ? new Date(stableRefund.completed_at).toISOString()
                : null,
            },
          }),
        };
      }

      const gatewayResult = await options.database.transaction(async (trx) => {
        // Match transaction 1's lock order (payment_transactions -> payment_refunds)
        // so the FK FOR KEY SHARE check on payment_webhook_events cannot deadlock
        // with a concurrent retry locking payment_transactions FOR UPDATE.
        await trx('payment_transactions')
          .where({ id: payment.id })
          .select('id')
          .forKeyShare()
          .first();
        await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [
          `refund:${stableRefund.id}`,
        ]);
        const current = await trx('payment_refunds')
          .where({ id: stableRefund.id })
          .forUpdate()
          .first<{
            status: 'pending' | 'succeeded' | 'failed';
            completed_at: Date | string | null;
          }>();
        if (current?.status === 'succeeded')
          return {
            status: 'succeeded' as const,
            failureCode: null,
            completedAt: current.completed_at
              ? new Date(current.completed_at)
              : at,
          };
        let result: Awaited<ReturnType<PaymentGatewayAdapter['refundCharge']>>;
        try {
          result = await gateway.refundCharge({
            paymentId: payment.id,
            refundId: stableRefund.id,
            amountVnd: stableRefund.amount_vnd,
            reason: stableRefund.reason,
          });
        } catch {
          await trx('payment_refunds').where({ id: stableRefund.id }).update({
            status: 'pending',
            failure_code: null,
            completed_at: null,
            updated_at: now(),
          });
          return {
            status: 'pending' as const,
            failureCode: null,
            completedAt: null,
          };
        }
        const completedAt = now();
        await trx('payment_refunds')
          .where({ id: stableRefund.id })
          .update({
            status: result.status,
            failure_code: result.failureCode ?? null,
            completed_at: completedAt,
            updated_at: now(),
          });
        const finalStatus = result.status;
        const webhookEventId = randomUUID();
        const webhookPayload = {
          paymentTransactionId: payment.id,
          refundId: stableRefund.id,
          bookingRef: payment.booking_ref,
          paymentEventId: webhookEventId,
          eventType: 'payment.refunded',
          status: finalStatus,
          amountVnd: stableRefund.amount_vnd,
          reason: stableRefund.reason,
          confirmedAtIso: completedAt.toISOString(),
        };
        await trx('payment_webhook_events').insert({
          id: webhookEventId,
          payment_id: payment.id,
          refund_id: stableRefund.id,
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
        });
        return {
          status: result.status,
          failureCode: result.failureCode ?? null,
          completedAt,
        };
      });

      const finalStatus = gatewayResult.status;
      const completedAt = gatewayResult.completedAt;

      return {
        fresh,
        response: paymentRefundResponseSchema.parse({
          data: {
            refundId: stableRefund.id,
            paymentId: payment.id,
            amountVnd: stableRefund.amount_vnd,
            reason: stableRefund.reason,
            status: finalStatus,
            completedAtIso: completedAt?.toISOString() ?? null,
          },
        }),
      };
    },
  };
}
