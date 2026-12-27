import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Knex } from 'knex';
import { saveOutcome } from '../callbacks/outcome';
import {
  ipnSchema,
  sandboxPayUrl,
  type MomoClient,
  type MomoResult,
} from './client';

interface Payment {
  id: string;
  booking_ref: string;
  amount_vnd: number;
  description: string;
  gateway: string;
  gateway_phase: string;
  gateway_checkout_url: string | null;
  gateway_transaction_id: string | null;
  status: string;
  expires_at: Date | string;
}
interface Refund {
  id: string;
  payment_id: string;
  amount_vnd: number;
  reason: string;
  status: string;
  gateway_phase: string;
}
const failures = new Set([
  98, 99, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1017, 1026, 2019, 4001,
  4002, 4100,
]);

export function createMomoService(options: {
  database: Knex;
  client: MomoClient;
  maxAttempts: number;
  now?: () => Date;
}) {
  const now = options.now ?? (() => new Date());
  const db = options.database;
  async function recordPayment(
    id: string,
    result: Pick<MomoResult, 'amount' | 'transId' | 'resultCode'>,
    requestId?: string,
  ) {
    await db.transaction(async (trx) => {
      const payment = await trx<Payment>('payment_transactions')
        .where({ id, gateway: 'momo_sandbox' })
        .forUpdate()
        .first();
      if (!payment || Number(payment.amount_vnd) !== result.amount)
        throw new Error('MOMO_PAYMENT_MISMATCH');
      if (
        result.resultCode === 0 &&
        (!result.transId || /^0+$/.test(result.transId))
      )
        throw new Error('MOMO_TRANSACTION_ID_MISSING');
      if (
        payment.gateway_transaction_id &&
        result.resultCode === 0 &&
        payment.gateway_transaction_id !== result.transId
      )
        throw new Error('MOMO_TRANSACTION_ID_MISMATCH');
      if (payment.status === 'succeeded') return;
      const status =
        result.resultCode === 0
          ? 'succeeded'
          : failures.has(result.resultCode)
            ? result.resultCode === 1005
              ? 'expired'
              : 'failed'
            : null;
      if (!status) return;
      const at = now();
      // A late paid notification must reach Core so it can refund an expired/cancelled booking.
      if (status === 'succeeded' || payment.status === 'pending')
        await saveOutcome(
          trx,
          payment,
          status,
          at,
          options.maxAttempts,
          requestId,
        );
      await trx('payment_transactions')
        .where({ id })
        .update({
          gateway_phase: 'done',
          gateway_transaction_id:
            result.resultCode === 0
              ? result.transId
              : payment.gateway_transaction_id,
          gateway_lease_token: null,
          gateway_lease_until: null,
          gateway_next_attempt_at: null,
          gateway_error_code: null,
          updated_at: at,
        });
    });
  }
  const router = Router();
  router.post('/momo/ipn', async (req, res, next) => {
    const parsed = ipnSchema.safeParse(req.body);
    if (!parsed.success || !options.client.verifyIpn(parsed.data)) {
      res.status(401).json({ code: 'INVALID_MOMO_IPN' });
      return;
    }
    const body = parsed.data;
    if (body.requestId !== body.orderId) {
      res.status(400).json({ code: 'MOMO_REQUEST_MISMATCH' });
      return;
    }
    try {
      await recordPayment(body.orderId, body, String(req.id));
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  async function claim(table: 'payment_transactions' | 'payment_refunds') {
    const at = now(),
      lease = randomUUID();
    return db.transaction(async (trx) => {
      const query = trx(table)
        .whereIn('gateway_phase', ['init', 'query'])
        .where('gateway_next_attempt_at', '<=', at)
        .where((q) =>
          q
            .whereNull('gateway_lease_until')
            .orWhere('gateway_lease_until', '<=', at),
        );
      if (table === 'payment_transactions')
        query.where({ gateway: 'momo_sandbox' });
      const row = await query
        .orderBy('gateway_next_attempt_at')
        .forUpdate()
        .skipLocked()
        .first<Payment | Refund>();
      if (!row) return null;
      // Persist uncertainty before HTTP: a crashed create/refund is queried before it can be resent.
      await trx(table)
        .where({ id: row.id })
        .update({
          gateway_phase: 'query',
          gateway_lease_token: lease,
          gateway_lease_until: new Date(at.getTime() + 90_000),
          gateway_attempt_count: trx.raw('gateway_attempt_count + 1'),
          updated_at: at,
        });
      return { row, lease };
    });
  }
  async function process(table: 'payment_transactions' | 'payment_refunds') {
    const job = await claim(table);
    if (!job) return false;
    const { row, lease } = job;
    const release = (values: Record<string, unknown>) =>
      db(table)
        .where({ id: row.id, gateway_lease_token: lease })
        .update({
          gateway_lease_token: null,
          gateway_lease_until: null,
          gateway_next_attempt_at: new Date(now().getTime() + 30_000),
          updated_at: now(),
          ...values,
        });
    try {
      if (table === 'payment_transactions') {
        const payment = row as Payment;
        const expired = new Date(payment.expires_at) <= now();
        if (
          now().getTime() - new Date(payment.expires_at).getTime() >
          24 * 60 * 60_000
        ) {
          await release({
            gateway_phase: 'done',
            gateway_error_code: 'MOMO_RECONCILIATION_REQUIRED',
          });
          return true;
        }
        const creating =
          payment.gateway_phase === 'init' &&
          !expired &&
          payment.status === 'pending';
        const result = creating
          ? await options.client.create(payment)
          : await options.client.query(payment.id);
        if (creating && result.resultCode === 0) {
          const url = result.payUrl && sandboxPayUrl(result.payUrl);
          if (!url || result.amount !== Number(payment.amount_vnd))
            throw new Error('MOMO_INVALID_CHECKOUT');
          await release({
            gateway_checkout_url: url,
            gateway_error_code: null,
          });
        } else if (!creating && result.resultCode === 42) {
          await release({
            gateway_phase: expired ? 'query' : 'init',
            gateway_error_code: null,
          });
        } else if (
          !creating &&
          (result.resultCode === 0 || failures.has(result.resultCode))
        ) {
          await recordPayment(payment.id, result);
          await release({ gateway_error_code: null });
        } else {
          await release({
            gateway_phase:
              !expired &&
              !payment.gateway_checkout_url &&
              [1000, 7000].includes(result.resultCode)
                ? 'init'
                : 'query',
            gateway_error_code: `MOMO_${result.resultCode}`,
          });
        }
      } else {
        const refund = row as Refund;
        const payment = await db<Payment>('payment_transactions')
          .where({ id: refund.payment_id, gateway: 'momo_sandbox' })
          .first();
        if (!payment?.gateway_transaction_id || payment.status !== 'succeeded')
          throw new Error('MOMO_REFUND_PAYMENT_MISSING');
        const creating = refund.gateway_phase === 'init';
        const response = creating
          ? await options.client.refund(refund, payment.gateway_transaction_id)
          : await options.client.query(refund.id, true);
        if (response.resultCode === 42) {
          await release({ gateway_phase: 'init' });
          return true;
        }
        const result = creating
          ? response
          : response.refundTrans?.find((item) => item.orderId === refund.id);
        if (!result || result.amount !== Number(refund.amount_vnd))
          throw new Error('MOMO_REFUND_RESPONSE_MISMATCH');
        const status =
          result.resultCode === 0 &&
          result.transId &&
          !/^0+$/.test(result.transId)
            ? 'succeeded'
            : failures.has(result.resultCode) ||
                [1080, 1081, 1088].includes(result.resultCode)
              ? 'failed'
              : null;
        if (!status) {
          await release({ gateway_error_code: `MOMO_${result.resultCode}` });
          return true;
        }
        await db.transaction(async (trx) => {
          await trx('payment_transactions')
            .where({ id: payment.id })
            .forKeyShare()
            .first();
          const current = await trx('payment_refunds')
            .where({ id: refund.id, gateway_lease_token: lease })
            .forUpdate()
            .first();
          if (!current || current.status !== 'pending') return;
          const at = now(),
            eventId = randomUUID();
          await trx('payment_refunds')
            .where({ id: refund.id })
            .update({
              status,
              completed_at: at,
              gateway_phase: 'done',
              gateway_lease_token: null,
              gateway_lease_until: null,
              gateway_next_attempt_at: null,
              gateway_error_code: null,
              failure_code:
                status === 'failed' ? `MOMO_${result.resultCode}` : null,
              updated_at: at,
            });
          const payload = {
            paymentTransactionId: payment.id,
            refundId: refund.id,
            bookingRef: payment.booking_ref,
            paymentEventId: eventId,
            eventType: 'payment.refunded',
            status,
            amountVnd: Number(refund.amount_vnd),
            reason: refund.reason,
            confirmedAtIso: at.toISOString(),
          };
          await trx('payment_webhook_events').insert({
            id: eventId,
            payment_id: payment.id,
            refund_id: refund.id,
            event_type: 'payment.refunded',
            payload,
            raw_body: JSON.stringify(payload),
            delivery_status: 'pending',
            attempt_count: 0,
            max_attempts: options.maxAttempts,
            next_attempt_at: at,
            request_id: randomUUID(),
            created_at: at,
            updated_at: at,
          });
        });
      }
    } catch {
      // Uncertain network outcomes remain pending; next poll queries the same order ID.
      await release({ gateway_error_code: 'MOMO_RETRY_REQUIRED' });
    }
    return true;
  }
  return {
    router,
    recordPayment,
    async tick() {
      const payment = await process('payment_transactions');
      const refund = await process('payment_refunds');
      return payment || refund;
    },
  };
}

export function startMomoWorker(
  service: ReturnType<typeof createMomoService>,
  onError: () => void,
) {
  let stopped = false,
    timer: NodeJS.Timeout | undefined,
    running: Promise<void> | undefined;
  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      running = (async () => {
        try {
          await service.tick();
        } catch {
          onError();
        } finally {
          running = undefined;
          schedule();
        }
      })();
    }, 1000);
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
