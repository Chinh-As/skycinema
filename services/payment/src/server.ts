import pino from 'pino';
import { startGracefulServer, startTelemetry } from '@skycinema/service-kit';
import { createAppWithLifecycle } from './app';
import { env } from './config';
import { db } from './db';
import {
  createCallbackWorker,
  startCallbackWorker,
} from './modules/callbacks/worker';

const logger = pino({ level: env.LOG_LEVEL });
const telemetryPromise = startTelemetry({ serviceName: 'skycinema-payment' });

const worker =
  env.PAYMENT_CALLBACK_ENABLED === 'true'
    ? startCallbackWorker(
        createCallbackWorker({
          database: db,
          url: env.PAYMENT_CALLBACK_URL,
          refundUrl:
            env.PAYMENT_REFUND_CALLBACK_URL ||
            env.PAYMENT_CALLBACK_URL.replace(
              /payment-callback$/,
              'refund-callback',
            ),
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

const { app, setDraining, closeRateLimitStore } = createAppWithLifecycle({
  onRedisError: (err) =>
    logger.error(
      { err, code: 'REDIS_RATE_LIMIT_ERROR' },
      'Redis rate-limit store error',
    ),
});

startGracefulServer({
  app,
  service: 'payment',
  port: env.PORT,
  logger,
  setDraining,
  shutdownTimeoutMs: env.PAYMENT_CALLBACK_TIMEOUT_MS + 10_000,
  onShutdown: async () => {
    const telemetry = await telemetryPromise;
    await worker?.stop();
    await closeRateLimitStore();
    await telemetry.shutdown();
    await db.destroy();
  },
});
