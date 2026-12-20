import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
  paymentCallbackPayloadSchema,
  type PaymentCallbackPayload,
} from '@skycinema/contracts';

export async function saveOutcome(
  trx: Knex.Transaction,
  payment: { id: string; booking_ref: string; amount_vnd: number },
  status: PaymentCallbackPayload['status'],
  at: Date,
  maxAttempts: number,
  requestId?: string,
  eventId = randomUUID() as string,
) {
  const id = payment.id;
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
    max_attempts: maxAttempts,
    next_attempt_at: at,
    request_id:
      requestId && /^[0-9a-f-]{36}$/i.test(requestId)
        ? requestId
        : randomUUID(),
    created_at: at,
    updated_at: at,
  });

  return eventId;
}

export async function expirePending(
  trx: Knex.Transaction,
  at: Date,
  maxAttempts: number,
  id?: string,
) {
  const query = trx('payment_transactions')
    .where({ status: 'pending', caller_service: 'core' })
    .where('expires_at', '<=', at)
    .forUpdate();
  if (id) query.where({ id });
  else query.orderBy('expires_at').skipLocked().limit(10);
  for (const row of await query)
    await saveOutcome(trx, row, 'expired', at, maxAttempts);
}
