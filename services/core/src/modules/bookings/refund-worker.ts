import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
  buildRefundIdempotencyKey,
  type RefundReason,
} from '@skycinema/contracts';
import type { PaymentServiceClient } from './payment-client';
import { updateBookingRefundProjection } from './booking-cancellation.repository';

export async function dispatchNextRefundJob(options: {
  database: Knex;
  client: PaymentServiceClient;
  now?: () => Date;
}) {
  const now = options.now ?? (() => new Date());
  const at = now(),
    lease = randomUUID();
  const claimed = await options.database.transaction(async (trx) => {
    const row = await trx('core_refund_jobs')
      .where((q) =>
        q.whereIn('status', ['pending']).where('next_attempt_at', '<=', at),
      )
      .orWhere((q) =>
        q.where({ status: 'processing' }).where('locked_until', '<=', at),
      )
      .orderBy('next_attempt_at')
      .forUpdate()
      .skipLocked()
      .first<{
        id: string;
        booking_id: string;
        payment_transaction_id: string;
        amount_vnd: number;
        reason: RefundReason;
        attempt_count: number;
      }>();
    if (!row) return null;
    await trx('core_refund_jobs')
      .where({ id: row.id })
      .update({
        status: 'processing',
        lease_token: lease,
        locked_until: new Date(at.getTime() + 120_000),
        attempt_count: row.attempt_count + 1,
        updated_at: at,
      });
    return { ...row, attempt_count: row.attempt_count + 1 };
  });
  if (!claimed) return false;
  try {
    const result = await options.client.refundTransaction(
      claimed.payment_transaction_id,
      { reason: claimed.reason, amountVnd: Number(claimed.amount_vnd) },
      buildRefundIdempotencyKey(
        claimed.booking_id,
        claimed.payment_transaction_id,
      ),
    );
    if (
      result.data.paymentId !== claimed.payment_transaction_id ||
      result.data.amountVnd !== Number(claimed.amount_vnd) ||
      result.data.reason !== claimed.reason
    )
      throw new Error('REFUND_RESPONSE_MISMATCH');
    if (result.data.status === 'pending') {
      await options
        .database('core_refund_jobs')
        .where({ id: claimed.id, lease_token: lease })
        .update({
          status: 'pending',
          locked_until: null,
          lease_token: null,
          attempt_count: 0,
          last_error_code: null,
          next_attempt_at: new Date(now().getTime() + 30_000),
          updated_at: now(),
        });
      return true;
    }
    if (result.data.status !== 'succeeded')
      throw new Error('REFUND_NOT_COMPLETED');
    await updateBookingRefundProjection(options.database, {
      bookingId: claimed.booking_id,
      refundId: result.data.refundId,
      refundStatus: 'refunded',
    });
    await options
      .database('core_refund_jobs')
      .where({ id: claimed.id, lease_token: lease })
      .update({
        status: 'done',
        locked_until: null,
        lease_token: null,
        last_error_code: null,
        updated_at: now(),
      });
  } catch {
    const exhausted = claimed.attempt_count >= 8;
    await options
      .database('core_refund_jobs')
      .where({ id: claimed.id, lease_token: lease })
      .update({
        status: exhausted ? 'failed' : 'pending',
        locked_until: null,
        lease_token: null,
        last_error_code: 'REFUND_RETRY_REQUIRED',
        next_attempt_at: new Date(
          now().getTime() + Math.min(60_000, 1000 * 2 ** claimed.attempt_count),
        ),
        updated_at: now(),
      });
    if (exhausted)
      await options
        .database('bookings')
        .where({ id: claimed.booking_id })
        .whereNot({ refund_status: 'refunded' })
        .update({ refund_status: 'failed', updated_at: now() });
  }
  return true;
}

export function startRefundWorker(options: {
  database: Knex;
  client: PaymentServiceClient;
  onError?: (error: unknown) => void;
}) {
  let stopped = false,
    timer: NodeJS.Timeout | undefined,
    running: Promise<void> | undefined;
  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      running = (async () => {
        try {
          for (let i = 0; i < 20 && !stopped; i++)
            if (!(await dispatchNextRefundJob(options))) break;
        } catch (error) {
          options.onError?.(error);
        } finally {
          running = undefined;
          schedule();
        }
      })();
    }, 2000);
    timer.unref();
  };
  schedule();
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
    },
  };
}
