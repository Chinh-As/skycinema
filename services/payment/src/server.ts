import { createApp } from './app';
import { env } from './config';
import { db } from './db';
import pino from 'pino';
import {
  createCallbackWorker,
  startCallbackWorker,
} from './modules/callbacks/worker';
const logger = pino({ level: env.LOG_LEVEL });
const worker =
  env.PAYMENT_CALLBACK_ENABLED === 'true'
    ? startCallbackWorker(
        createCallbackWorker({
          database: db,
          url: env.PAYMENT_CALLBACK_URL,
          secret: env.PAYMENT_CALLBACK_SECRET,
          timeoutMs: env.PAYMENT_CALLBACK_TIMEOUT_MS,
          maxAttempts: env.PAYMENT_CALLBACK_MAX_ATTEMPTS,
        }),
        env.PAYMENT_CALLBACK_POLL_MS,
        () =>
          logger.error(
            { code: 'CALLBACK_WORKER_ERROR' },
            'Callback worker failed; event retained for recovery',
          ),
      )
    : null;
const server = createApp().listen(env.PORT, '0.0.0.0', () =>
  console.log('payment listening on ' + env.PORT),
);
const shutdown = () => {
  server.close(() => {
    void (async () => {
      await worker?.stop();
      await db.destroy();
      process.exit(0);
    })();
  });
  setTimeout(
    () => process.exit(1),
    env.PAYMENT_CALLBACK_TIMEOUT_MS + 10000,
  ).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
