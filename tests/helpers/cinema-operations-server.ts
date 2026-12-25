// Child process for Playwright. No clock controls or test routes in either service.
import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mock } from 'node:test';
import { once } from 'node:events';
import knex from 'knex';

async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Expected a TCP port');
  return 'http://127.0.0.1:' + address.port;
}

const database = process.env.CINEMAS_TEST_DATABASE_URL;
const paymentDatabase = process.env.PAYMENT_TEST_DATABASE_URL;
if (!database || !paymentDatabase || !process.send)
  throw new Error(
    'Run only via the cinema operations spec with test databases',
  );
const core = createServer(),
  payment = createServer();
const base = await listen(core);
const paymentUrl = await listen(payment);
const callback = base + '/api/v1/internal/bookings/payment-callback';
const secret = randomUUID();
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: database,
  JWT_ACCESS_SECRET: randomUUID(),
  PAYMENT_API_BASE_URL: paymentUrl,
  PAYMENT_CALLBACK_ENABLED: 'true',
  PAYMENT_SIMULATION_ENABLED: 'true',
  PAYMENT_CALLBACK_SECRET: secret,
  PAYMENT_SERVICE_SECRET: randomUUID(),
  PAYMENT_CALLBACK_URL: callback,
  CINEMAS_API_BASE_URL: '',
  REDIS_URL: '',
  NOTIFICATION_API_BASE_URL: '',
});
const { setupCinemasTestEnv } = await import('../cinemas/cinemas-test-env');
const env = await setupCinemasTestEnv();
const schema = 'payment_ops_' + randomUUID().replaceAll('-', '');
const admin = knex({ client: 'pg', connection: paymentDatabase });
let stopPayment: (() => Promise<void>) | undefined;
try {
  await admin.schema.createSchema(schema);
  const url = new URL(paymentDatabase);
  url.searchParams.set('options', '-c search_path=' + schema);
  process.env.DATABASE_URL = url.href;
  const { db } = await import('../../services/payment/src/db');
  stopPayment = () => db.destroy();
  await db.migrate.latest({
    directory: 'services/payment/migrations',
    schemaName: schema,
  });
  const { createApp } = await import('../../services/payment/src/app');
  const { createCallbackWorker, startCallbackWorker } =
    await import('../../services/payment/src/modules/callbacks/worker');
  core.on('request', env.app);
  payment.on('request', createApp());
  const worker = startCallbackWorker(
    createCallbackWorker({
      database: db,
      url: callback,
      secret,
      timeoutMs: 5000,
    }),
    100,
    () => console.error('Payment callback failed'),
  );
  stopPayment = async () => {
    await worker.stop();
    await db.destroy();
  };
  process.on('message', (now: number) => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['Date'], now });
    process.send?.('advanced');
  });
  const done = once(process, 'disconnect');
  process.send(base);
  await done;
} finally {
  mock.timers.reset();
  core.close();
  payment.close();
  await stopPayment?.();
  await env.teardown();
  await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
  await admin.destroy();
}
