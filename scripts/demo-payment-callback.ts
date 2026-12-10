import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import knex from 'knex';
import { verifyPaymentCallbackSignature } from '@skycinema/contracts/payment-signature';
import { createPaymentService } from '../services/payment/src/modules/transactions/service';
import { createPaymentCompletionService } from '../services/payment/src/modules/callbacks/service';
import {
  createCallbackWorker,
  startCallbackWorker,
} from '../services/payment/src/modules/callbacks/worker';
const connection =
  process.env.PAYMENT_CALLBACK_DEMO_DATABASE_URL ||
  'postgresql://sky_payment:local_payment_only@localhost:5542/sky_payment_callback_demo_test';
const parsed = new URL(connection);
if (
  !['localhost', '127.0.0.1'].includes(parsed.hostname) ||
  !parsed.pathname.endsWith('_test')
)
  throw Error('Demo only allows a local database ending _test');
const database = knex({ client: 'pg', connection, pool: { min: 0, max: 5 } }),
  secret = 'local-demo-callback-key-not-for-deploy';
let clock = new Date(),
  runner: ReturnType<typeof startCallbackWorker> | null = null;
const deliveries: {
    id: string;
    raw: string;
    timestamp: string;
    requestId: string;
  }[] = [],
  processed = new Set<string>();
const core = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8');
  const signature = verifyPaymentCallbackSignature({
    rawBody: raw,
    timestampHeader: req.headers['x-payment-timestamp'] as string | undefined,
    signatureHeader: req.headers['x-payment-signature'] as string | undefined,
    secret,
    nowEpochSec: Math.floor(clock.getTime() / 1000),
  });
  if (
    req.url !== '/api/v1/internal/bookings/payment-callback' ||
    !signature.ok
  ) {
    res.writeHead(401).end();
    return;
  }
  const body = JSON.parse(raw);
  const duplicate = processed.has(body.paymentEventId);
  processed.add(body.paymentEventId);
  deliveries.push({
    id: body.paymentEventId,
    raw,
    timestamp: String(req.headers['x-payment-timestamp']),
    requestId: String(req.headers['x-request-id']),
  });
  if (deliveries.length === 1) {
    req.socket.destroy();
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      data: {
        accepted: true,
        alreadyProcessed: duplicate,
        bookingRef: body.bookingRef,
        bookingStatus: 'confirmed',
        outcome: 'confirmed',
        refundRequired: false,
      },
    }),
  );
});
try {
  await database.migrate.latest({
    directory: resolve('services/payment/migrations'),
    loadExtensions: ['.cjs'],
  });
  await new Promise<void>((resolve) => core.listen(0, '127.0.0.1', resolve));
  const address = core.address();
  if (!address || typeof address === 'string')
    throw Error('Mock server port unavailable');
  const transactions = createPaymentService({
    database,
    frontendUrl: 'http://localhost:8080',
    now: () => clock,
  });
  const completion = createPaymentCompletionService({
    database,
    maxAttempts: 5,
    now: () => clock,
  });
  const transaction = await transactions.create({
    bookingRef: 'DEMO-CALLBACK-' + randomUUID().slice(0, 8),
    amountVnd: 305000,
    currency: 'VND',
    expiresAtIso: new Date(clock.getTime() + 240000).toISOString(),
    description: 'Giao dich mau voi Core gia lap',
    idempotencyKey: randomUUID(),
  });
  const requestId = randomUUID();
  const event = await completion.record(
    transaction.response.data.paymentTransactionId,
    'succeeded',
    requestId,
  );
  const worker = createCallbackWorker({
    database,
    url:
      'http://127.0.0.1:' +
      address.port +
      '/api/v1/internal/bookings/payment-callback',
    secret,
    timeoutMs: 1000,
    now: () => clock,
  });
  let workerFailed = false;
  runner = startCallbackWorker(worker, 100, () => {
    workerFailed = true;
  });
  async function waitFor(status: string) {
    const until = Date.now() + 10000;
    while (Date.now() < until) {
      if (workerFailed) throw Error('Worker failed');
      const result = await completion.getEvent(event.data.paymentEventId);
      if (result?.data.deliveryStatus === status) return result;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw Error('Timed out waiting for ' + status);
  }
  await waitFor('retry_wait');
  clock = new Date(clock.getTime() + 11000);
  const result = await waitFor('delivered');
  assert.equal(deliveries.length, 2);
  assert.equal(processed.size, 1);
  assert.equal(deliveries[0].id, deliveries[1].id);
  assert.equal(deliveries[0].raw, deliveries[1].raw);
  assert.notEqual(deliveries[0].timestamp, deliveries[1].timestamp);
  assert.equal(deliveries[1].requestId, requestId);
  assert.equal(result.data.ack?.data.alreadyProcessed, true);
  console.log(
    JSON.stringify(
      {
        demo: 'Core giả lập xử lý lần 1 rồi mất ACK; Payment gửi lại an toàn',
        paymentTransactionId: transaction.response.data.paymentTransactionId,
        paymentEventId: event.data.paymentEventId,
        httpDeliveries: deliveries.length,
        uniqueCoreEvents: processed.size,
        sameEventAndRawBody: true,
        newTimestampOnRetry: true,
        forwardedRequestId: true,
        status: result.data.deliveryStatus,
        ackAlreadyProcessed: result.data.ack?.data.alreadyProcessed,
        attempts: result.data.attempts,
        refundRequired: result.data.refundRequired,
      },
      null,
      2,
    ),
  );
} finally {
  await runner?.stop();
  core.closeAllConnections();
  await new Promise<void>((resolve) => core.close(() => resolve()));
  await database.destroy();
}
