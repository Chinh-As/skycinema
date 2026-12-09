import type { Knex } from 'knex';
import { randomUUID } from 'node:crypto';
import type {
  PaymentTransactionRequest,
  PaymentTransactionResponse,
} from '@skycinema/contracts';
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
}) {
  const now = options.now ?? (() => new Date());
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
  };
}
