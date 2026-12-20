import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { EnqueueNotificationEmail } from '@skycinema/contracts';
import type { NotificationServiceClient } from './notification-client';

const MAX_OUTBOX_ATTEMPTS = 5;

export interface OutboxWorkerHandle {
  stop: () => Promise<void>;
}

export async function dispatchNextOutboxRow(options: {
  database: Knex;
  client: NotificationServiceClient;
  now?: () => Date;
}): Promise<boolean> {
  const now = options.now ?? (() => new Date());
  const at = now();
  const leaseUntil = new Date(at.getTime() + 30_000);

  const claimed = await options.database.transaction(async (trx) => {
    const res = await trx.raw<{
      rows: Array<{
        id: string;
        idempotency_key: string;
        template_key: EnqueueNotificationEmail['templateKey'];
        recipient_email: string;
        reference_type: 'user' | 'booking';
        reference_id: string;
        payload: Record<string, unknown>;
        attempt_count: number;
      }>;
    }>(
      `
      SELECT id, idempotency_key, template_key, recipient_email,
             reference_type, reference_id, payload, attempt_count
      FROM core_notification_outbox
      WHERE (status IN ('pending', 'retry_wait') AND next_attempt_at <= ?)
         OR (status = 'sending' AND locked_until <= ?)
      ORDER BY next_attempt_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
      `,
      [at, at],
    );
    const row = res.rows[0];
    if (!row) return null;

    await trx('core_notification_outbox')
      .where({ id: row.id })
      .update({
        status: 'sending',
        attempt_count: row.attempt_count + 1,
        locked_until: leaseUntil,
        updated_at: at,
      });
    return { ...row, attempt_count: row.attempt_count + 1 };
  });

  if (!claimed) return false;

  try {
    await options.client.enqueueEmail({
      idempotencyKey: claimed.idempotency_key,
      requestId: randomUUID(),
      payload: {
        templateKey: claimed.template_key,
        recipientEmail: claimed.recipient_email,
        referenceType: claimed.reference_type,
        referenceId: claimed.reference_id,
        payload: claimed.payload,
      } as EnqueueNotificationEmail,
    });
    const doneAt = now();
    await options
      .database('core_notification_outbox')
      .where({ id: claimed.id })
      .update({
        status: 'sent',
        sent_at: doneAt,
        locked_until: null,
        last_error_code: null,
        updated_at: doneAt,
      });
  } catch (err) {
    const failedAt = now();
    const code = String(
      err instanceof Error ? err.message : 'OUTBOX_ERROR',
    ).slice(0, 64);
    const exhausted = claimed.attempt_count >= MAX_OUTBOX_ATTEMPTS;
    const delayMs = Math.min(60_000, 1000 * 2 ** claimed.attempt_count);
    await options
      .database('core_notification_outbox')
      .where({ id: claimed.id })
      .update({
        status: exhausted ? 'dead' : 'retry_wait',
        locked_until: null,
        last_error_code: code,
        next_attempt_at: new Date(failedAt.getTime() + delayMs),
        updated_at: failedAt,
      });
  }

  return true;
}

export function startOutboxDispatcherWorker(options: {
  database: Knex;
  client: NotificationServiceClient;
  pollMs?: number;
  onError?: (err: unknown) => void;
}): OutboxWorkerHandle {
  const pollMs = options.pollMs ?? 2000;
  let stopped = false;
  let activeRun: Promise<void> | null = null;
  let timer: NodeJS.Timeout | null = null;

  const tick = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      activeRun = (async () => {
        try {
          while (!stopped) {
            const did = await dispatchNextOutboxRow({
              database: options.database,
              client: options.client,
            });
            if (!did) break;
          }
        } catch (err) {
          options.onError?.(err);
        } finally {
          activeRun = null;
          tick();
        }
      })();
    }, pollMs);
    timer.unref?.();
  };

  tick();

  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (activeRun) await activeRun;
    },
  };
}
