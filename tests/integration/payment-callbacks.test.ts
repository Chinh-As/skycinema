import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import knex from 'knex';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createServer, type Server } from 'node:http';
import { verifyPaymentCallbackSignature } from '@skycinema/contracts/payment-signature';
import { createPaymentService } from '../../services/payment/src/modules/transactions/service';
import { createPaymentCompletionService } from '../../services/payment/src/modules/callbacks/service';
import { createCallbackWorker } from '../../services/payment/src/modules/callbacks/worker';
const connection =
  process.env.PAYMENT_TEST_DATABASE_URL ||
  'postgresql://sky_payment:local_payment_only@localhost:5542/sky_payment_test';
const dbUrl = new URL(connection);
if (
  !dbUrl.pathname.endsWith('_test') ||
  !['localhost', '127.0.0.1'].includes(dbUrl.hostname)
)
  throw Error('Only local test database permitted');
const database = knex({ client: 'pg', connection, pool: { min: 0, max: 6 } }),
  directory = resolve('services/payment/migrations'),
  secret = 'local-payment-callback-secret-change-me';
let clock = new Date();
const servers: Server[] = [];
const transactions = createPaymentService({
  database,
  frontendUrl: 'http://localhost:8080',
  now: () => clock,
});
const complete = (maxAttempts = 5, eventId?: () => string) =>
  createPaymentCompletionService({
    database,
    maxAttempts,
    now: () => clock,
    eventId,
  });
async function pending() {
  return (
    await transactions.create({
      bookingRef: 'SKC-CALLBACK-' + randomUUID().slice(0, 8),
      amountVnd: 305000,
      currency: 'VND',
      expiresAtIso: new Date(clock.getTime() + 240000).toISOString(),
      description: 'Callback test',
      idempotencyKey: randomUUID(),
    })
  ).response.data.paymentTransactionId;
}
function ackFor(bookingRef: string, alreadyProcessed = false, refund = false) {
  return {
    data: {
      accepted: true,
      alreadyProcessed,
      bookingRef,
      bookingStatus: refund ? 'expired' : 'confirmed',
      outcome: refund ? 'late_payment_refund_required' : 'confirmed',
      refundRequired: refund,
    },
  };
}
async function mockCore(
  mode: 'ok' | 'drop-first' | '503' | '401' | 'refund' | 'timeout' = 'ok',
) {
  const received: {
      raw: string;
      id: string;
      timestamp: string;
      requestId: string;
    }[] = [],
    seen = new Set<string>();
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    const verified = verifyPaymentCallbackSignature({
      rawBody: raw,
      timestampHeader: req.headers['x-payment-timestamp'] as string | undefined,
      signatureHeader: req.headers['x-payment-signature'] as string | undefined,
      secret,
      nowEpochSec: Math.floor(clock.getTime() / 1000),
    });
    if (!verified.ok || mode === '401') {
      res.writeHead(401).end();
      return;
    }
    const body = JSON.parse(raw);
    received.push({
      raw,
      id: body.paymentEventId,
      timestamp: String(req.headers['x-payment-timestamp']),
      requestId: String(req.headers['x-request-id']),
    });
    if (mode === '503') {
      res.writeHead(503).end();
      return;
    }
    if (mode === 'timeout') return;
    const duplicate = seen.has(body.paymentEventId);
    seen.add(body.paymentEventId);
    if (mode === 'drop-first' && received.length === 1) {
      req.socket.destroy();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify(
        body.status === 'expired'
          ? {
              data: {
                accepted: true,
                alreadyProcessed: duplicate,
                bookingRef: body.bookingRef,
                bookingStatus: 'expired',
                outcome: 'failed_expired_or_cancelled',
                refundRequired: false,
              },
            }
          : ackFor(body.bookingRef, duplicate, mode === 'refund'),
      ),
    );
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing mock port');
  return {
    url:
      'http://127.0.0.1:' +
      address.port +
      '/api/v1/internal/bookings/payment-callback',
    received,
    seen,
  };
}
function worker(
  url: string,
  overrides: Partial<{
    secret: string;
    timeoutMs: number;
    fetchImpl: typeof fetch;
  }> = {},
) {
  return createCallbackWorker({
    database,
    url,
    secret,
    timeoutMs: 1000,
    now: () => clock,
    ...overrides,
  });
}
beforeAll(async () => {
  await database.migrate.latest({ directory, loadExtensions: ['.cjs'] });
});
beforeEach(async () => {
  clock = new Date();
  await database.raw(
    'TRUNCATE payment_webhook_attempts, payment_webhook_events, payment_refunds, payment_transactions',
  );
});
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
afterAll(async () => {
  await database.destroy();
});
describe('Callback transactional outbox + actual HTTP Core mock', () => {
  it('records payment and one immutable event, including concurrent repeated outcome', async () => {
    const id = await pending();
    const outcomes = await Promise.all([
      complete().record(id, 'succeeded'),
      complete().record(id, 'succeeded'),
    ]);
    expect(outcomes[0].data.paymentEventId).toBe(
      outcomes[1].data.paymentEventId,
    );
    expect(outcomes.filter((x) => !x.data.alreadyRecorded)).toHaveLength(1);
    expect(
      (await database('payment_transactions').where({ id }).first()).status,
    ).toBe('succeeded');
    expect(
      (await database('payment_webhook_events').count('* as n').first())?.n,
    ).toBe('1');
  });
  it('rolls back payment status if event insert fails', async () => {
    const id = await pending();
    await expect(
      complete(5, () => 'not-a-uuid-event').record(id, 'succeeded'),
    ).rejects.toBeTruthy();
    expect(
      (await database('payment_transactions').where({ id }).first()).status,
    ).toBe('pending');
    expect(
      (await database('payment_webhook_events').count('* as n').first())?.n,
    ).toBe('0');
  });
  it('does not allow conflicting or late simulation', async () => {
    const id = await pending();
    await complete().record(id, 'failed');
    await expect(complete().record(id, 'succeeded')).rejects.toMatchObject({
      code: 'PAYMENT_ALREADY_FINAL',
    });
    const late = await pending();
    clock = new Date(clock.getTime() + 300000);
    await expect(complete().record(late, 'succeeded')).rejects.toMatchObject({
      code: 'PAYMENT_EXPIRED',
    });
    expect(
      (await database('payment_transactions').where({ id: late }).first())
        .status,
    ).toBe('expired');
  });
  it('expires an abandoned transaction and sends exactly one event', async () => {
    const core = await mockCore();
    const id = await pending();
    clock = new Date(clock.getTime() + 300000);
    expect(await worker(core.url).processNext()).toBe(true);
    expect(await worker(core.url).processNext()).toBe(false);
    expect(
      await database('payment_webhook_events')
        .where({ payment_id: id })
        .select('event_type', 'delivery_status'),
    ).toEqual([
      { event_type: 'payment.expired', delivery_status: 'delivered' },
    ]);
  });
  it('sends valid HMAC via HTTP and stores ACK/attempt', async () => {
    const core = await mockCore(),
      id = await pending(),
      event = await complete().record(id, 'succeeded');
    expect(await worker(core.url).processNext()).toBe(true);
    const state = await complete().getEvent(event.data.paymentEventId);
    expect(state?.data.deliveryStatus).toBe('delivered');
    expect(state?.data.ack?.data.accepted).toBe(true);
    expect(state?.data.attempts[0].status).toBe('delivered');
    expect(core.seen.size).toBe(1);
  });
  it('records failure payload too', async () => {
    const id = await pending(),
      event = await complete().record(id, 'failed');
    const stored = await database('payment_webhook_events')
      .where({ id: event.data.paymentEventId })
      .first();
    expect(JSON.parse(stored.raw_body).status).toBe('failed');
    expect(stored.event_type).toBe('payment.failed');
  });
  it('retries lost ACK with the same event/body, new timestamp and duplicate ACK', async () => {
    const core = await mockCore('drop-first'),
      id = await pending(),
      event = await complete().record(id, 'succeeded');
    await worker(core.url).processNext();
    expect(
      (await complete().getEvent(event.data.paymentEventId))?.data
        .deliveryStatus,
    ).toBe('retry_wait');
    expect(await worker(core.url).processNext()).toBe(false);
    clock = new Date(clock.getTime() + 11000);
    await worker(core.url).processNext();
    expect(core.received).toHaveLength(2);
    expect(core.received[0].id).toBe(core.received[1].id);
    expect(core.received[0].raw).toBe(core.received[1].raw);
    expect(core.received[0].timestamp).not.toBe(core.received[1].timestamp);
    expect(core.seen.size).toBe(1);
    expect(
      (await complete().getEvent(event.data.paymentEventId))?.data.ack?.data
        .alreadyProcessed,
    ).toBe(true);
  });
  it('permanently stops after max retry attempts', async () => {
    const core = await mockCore('503'),
      id = await pending(),
      event = await complete(2).record(id, 'succeeded');
    await worker(core.url).processNext();
    clock = new Date(clock.getTime() + 11000);
    await worker(core.url).processNext();
    const state = await complete().getEvent(event.data.paymentEventId);
    expect(state?.data.deliveryStatus).toBe('dead');
    expect(state?.data.attemptCount).toBe(2);
    expect(await worker(core.url).processNext()).toBe(false);
  });
  it('does not retry rejected HMAC signature', async () => {
    const core = await mockCore(),
      id = await pending(),
      event = await complete().record(id, 'succeeded');
    await worker(core.url, { secret: secret + 'wrong' }).processNext();
    const state = await complete().getEvent(event.data.paymentEventId);
    expect(state?.data.deliveryStatus).toBe('dead');
    expect(state?.data.attempts[0].httpStatus).toBe(401);
    expect(core.seen.size).toBe(0);
  });
  it('aborts real HTTP timeout and records retry', async () => {
    const core = await mockCore('timeout'),
      id = await pending(),
      event = await complete().record(id, 'succeeded');
    await worker(core.url, { timeoutMs: 30 }).processNext();
    expect(
      (await complete().getEvent(event.data.paymentEventId))?.data
        .lastErrorCode,
    ).toBe('CALLBACK_TIMEOUT');
  });
  it('claims each event only once across concurrent workers', async () => {
    const core = await mockCore(),
      id = await pending();
    await complete().record(id, 'succeeded');
    const results = await Promise.all([
      worker(core.url).processNext(),
      worker(core.url).processNext(),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(core.received).toHaveLength(1);
  });
  it('stores refundRequired without issuing any refund or changing successful payment', async () => {
    const core = await mockCore('refund'),
      id = await pending(),
      event = await complete().record(id, 'succeeded');
    await worker(core.url).processNext();
    expect(
      (await complete().getEvent(event.data.paymentEventId))?.data
        .refundRequired,
    ).toBe(true);
    expect((await database('payment_refunds').count('* as n').first())?.n).toBe(
      '0',
    );
    expect(
      (await database('payment_transactions').where({ id }).first()).status,
    ).toBe('succeeded');
  });
  it('performs HTTP outside DB transaction/row lock', async () => {
    const id = await pending(),
      event = await complete().record(id, 'succeeded');
    const stored = await database('payment_webhook_events')
      .where({ id: event.data.paymentEventId })
      .first();
    let locked = false;
    const fn: typeof fetch = async () => {
      await database.transaction(async (trx) => {
        await trx('payment_webhook_events')
          .where({ id: stored.id })
          .forUpdate()
          .noWait()
          .first();
        locked = true;
      });
      return new Response(JSON.stringify(ackFor(stored.payload.bookingRef)));
    };
    await worker('http://localhost/mock', { fetchImpl: fn }).processNext();
    expect(locked).toBe(true);
    expect((await complete().getEvent(stored.id))?.data.deliveryStatus).toBe(
      'delivered',
    );
  });
  it('recovers expired lease and fences stale worker result', async () => {
    const id = await pending(),
      event = await complete().record(id, 'succeeded');
    const stored = await database('payment_webhook_events')
      .where({ id: event.data.paymentEventId })
      .first();
    let release!: (value: Response) => void, entered!: () => void;
    const entering = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const slow: typeof fetch = async () => {
      entered();
      return new Promise<Response>((resolve) => {
        release = resolve;
      });
    };
    const first = worker('http://localhost/mock', {
      timeoutMs: 1000,
      fetchImpl: slow,
    }).processNext();
    await entering;
    clock = new Date(clock.getTime() + 7001);
    const second: typeof fetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          JSON.stringify(ackFor(stored.payload.bookingRef, false, true)),
        ),
      );
    await worker('http://localhost/mock', { fetchImpl: second }).processNext();
    release(new Response(JSON.stringify(ackFor(stored.payload.bookingRef))));
    await first;
    const state = await complete().getEvent(event.data.paymentEventId);
    expect(state?.data.refundRequired).toBe(true);
    expect(state?.data.attemptCount).toBe(2);
    expect(state?.data.attempts.map((a) => a.status)).toEqual([
      'lease_expired',
      'delivered',
    ]);
  });
  it('recovers crash on final attempt without exceeding retry cap', async () => {
    const id = await pending(),
      event = await complete(1).record(id, 'succeeded');
    await database('payment_webhook_events')
      .where({ id: event.data.paymentEventId })
      .update({
        delivery_status: 'sending',
        attempt_count: 1,
        lease_token: randomUUID(),
        locked_until: new Date(clock.getTime() - 1),
      });
    await database('payment_webhook_attempts').insert({
      id: randomUUID(),
      event_id: event.data.paymentEventId,
      lease_token: randomUUID(),
      attempt_no: 1,
      status: 'sending',
      started_at: new Date(clock.getTime() - 100),
    });
    expect(await worker('http://localhost/mock').processNext()).toBe(false);
    expect(
      (await complete().getEvent(event.data.paymentEventId))?.data
        .deliveryStatus,
    ).toBe('dead');
  });
});
