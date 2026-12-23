import { expirePending } from './outcome';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { sendPaymentCallback, type DeliveryResult } from './sender';
import { sendRefundCallback, type RefundDeliveryResult } from './refund-sender';
const BACKOFF_MS = [10000, 30000, 120000, 300000];
export function retryDelayMs(attempt: number): number {
  return (
    BACKOFF_MS[Math.min(Math.max(attempt - 1, 0), BACKOFF_MS.length - 1)] ??
    300000
  );
}
export function createCallbackWorker(options: {
  database: Knex;
  url: string;
  secret: string;
  timeoutMs: number;
  maxAttempts?: number;
  now?: () => Date;
  fetchImpl?: typeof fetch;
  refundUrl?: string;
}) {
  const { database } = options,
    now = options.now ?? (() => new Date());
  const leaseMs = options.timeoutMs * 2 + 5000;
  return {
    async processNext() {
      const at = now();
      const event = await database.transaction(async (trx) => {
        await expirePending(trx, at, options.maxAttempts ?? 5);
        const row = await trx('payment_webhook_events')
          .whereIn('event_type', [
            'payment.succeeded',
            'payment.failed',
            'payment.expired',
            'payment.refunded',
          ])
          .andWhere((q) => {
            q.where((sub) =>
              sub
                .whereIn('delivery_status', ['pending', 'retry_wait'])
                .andWhere('next_attempt_at', '<=', at),
            ).orWhere((sub) =>
              sub
                .where({ delivery_status: 'sending' })
                .andWhere('locked_until', '<=', at),
            );
          })
          .orderBy('created_at')
          .forUpdate()
          .skipLocked()
          .first();
        if (!row) return null;
        if (row.delivery_status === 'sending')
          await trx('payment_webhook_attempts')
            .where({ event_id: row.id, status: 'sending' })
            .update({
              status: 'lease_expired',
              error_code: 'LEASE_EXPIRED',
              finished_at: at,
            });
        if (row.attempt_count >= row.max_attempts) {
          await trx('payment_webhook_events').where({ id: row.id }).update({
            delivery_status: 'dead',
            next_attempt_at: null,
            locked_until: null,
            lease_token: null,
            last_error_code: 'RETRY_EXHAUSTED',
            updated_at: at,
          });
          return null;
        }
        const count = row.attempt_count + 1,
          token = randomUUID();
        await trx('payment_webhook_events')
          .where({ id: row.id })
          .update({
            delivery_status: 'sending',
            attempt_count: count,
            lease_token: token,
            locked_until: new Date(at.getTime() + leaseMs),
            last_attempt_at: at,
            updated_at: at,
          });
        await trx('payment_webhook_attempts').insert({
          id: randomUUID(),
          event_id: row.id,
          lease_token: token,
          attempt_no: count,
          status: 'sending',
          started_at: at,
        });
        return { ...row, attempt_count: count, lease_token: token };
      });
      if (!event) return false;
      let result: DeliveryResult | RefundDeliveryResult;
      try {
        const payload =
          typeof event.payload === 'string'
            ? JSON.parse(event.payload)
            : event.payload;
        const callbackOptions = {
          rawBody: event.raw_body,
          eventId: event.id,
          bookingRef: String(payload.bookingRef),
          requestId: event.request_id ?? event.id,
          url: options.url,
          secret: options.secret,
          timestampSec: Math.floor(now().getTime() / 1000),
          timeoutMs: options.timeoutMs,
          fetchImpl: options.fetchImpl,
        };
        result =
          event.event_type === 'payment.refunded'
            ? await sendRefundCallback({
                ...callbackOptions,
                url:
                  options.refundUrl ??
                  options.url.replace(/payment-callback$/, 'refund-callback'),
              })
            : await sendPaymentCallback(callbackOptions);
      } catch {
        result = {
          kind: 'dead',
          httpStatus: null,
          errorCode: 'INVALID_EVENT_PAYLOAD',
          ack: null,
        };
      }
      const finished = now();
      const delivery =
        result.kind === 'retry' && event.attempt_count >= event.max_attempts
          ? 'dead'
          : result.kind === 'retry'
            ? 'retry_wait'
            : result.kind;
      await database.transaction(async (trx) => {
        const changed = await trx('payment_webhook_events')
          .where({
            id: event.id,
            lease_token: event.lease_token,
            delivery_status: 'sending',
          })
          .update({
            delivery_status: delivery,
            lease_token: null,
            locked_until: null,
            next_attempt_at:
              delivery === 'retry_wait'
                ? new Date(
                    finished.getTime() + retryDelayMs(event.attempt_count),
                  )
                : null,
            last_http_status: result.httpStatus,
            last_error_code: result.errorCode,
            delivered_at: delivery === 'delivered' ? finished : null,
            ack_payload: result.ack,
            requires_refund:
              result.ack && 'refundRequired' in result.ack.data
                ? result.ack.data.refundRequired
                : false,
            updated_at: finished,
          })
          .returning('id');
        if (!changed.length) return;
        await trx('payment_webhook_attempts')
          .where({
            event_id: event.id,
            lease_token: event.lease_token,
            status: 'sending',
          })
          .update({
            status: delivery,
            http_status: result.httpStatus,
            error_code: result.errorCode,
            finished_at: finished,
          });
      });
      return true;
    },
  };
}
export function startCallbackWorker(
  worker: ReturnType<typeof createCallbackWorker>,
  pollMs: number,
  onError: () => void,
) {
  let stopped = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    active: Promise<void> = Promise.resolve();
  const tick = () => {
    active = (async () => {
      try {
        for (let i = 0; i < 5 && !stopped; i++) {
          if (!(await worker.processNext())) break;
        }
      } catch {
        onError();
      } finally {
        if (!stopped) {
          timer = setTimeout(tick, pollMs);
          timer.unref();
        }
      }
    })();
  };
  tick();
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await active;
    },
  };
}
