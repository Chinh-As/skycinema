import pino from 'pino';
import { startGracefulServer, startTelemetry } from '@skycinema/service-kit';
import { createAppWithLifecycle } from './app';
import { env } from './config';
import { db } from './db';
import {
  createNotificationEmailService,
  createNotificationMailer,
} from './modules/emails/service';
import { startNotificationEmailWorker } from './modules/emails/worker';

const logger = pino({ level: env.LOG_LEVEL });
const telemetryPromise = startTelemetry({
  serviceName: 'skycinema-notification',
});

const notificationPayloadKey =
  env.NOTIFICATION_PAYLOAD_KEY || env.DEMO_PAYLOAD_KEY;
const worker = /^[a-f0-9]{64}$/i.test(notificationPayloadKey)
  ? startNotificationEmailWorker({
      service: createNotificationEmailService({
        database: db,
        encryptionKey: notificationPayloadKey,
        mailer: createNotificationMailer({
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          from: env.SMTP_FROM,
          username: env.SMTP_USER,
          password: env.SMTP_PASSWORD,
        }),
      }),
      onError: (err) =>
        logger.error(
          { err, code: 'NOTIFICATION_WORKER_ERROR' },
          'Notification email worker tick failed',
        ),
    })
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
  service: 'notification',
  port: env.PORT,
  logger,
  setDraining,
  onShutdown: async () => {
    const telemetry = await telemetryPromise;
    await worker?.stop();
    await closeRateLimitStore();
    await telemetry.shutdown();
    await db.destroy();
  },
});
