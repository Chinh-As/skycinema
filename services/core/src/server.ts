import pino from 'pino';
import { startGracefulServer, startTelemetry } from '@skycinema/service-kit';
import { createAppWithLifecycle } from './app';
import { env } from './config';
import { db } from './db';
import { startHoldReaperWorker } from './modules/bookings/hold-reaper-worker';
import { SeatEventBus } from './modules/bookings/seat-stream';
import { createSeatWebSocketAdapter } from './modules/bookings/seat-websocket';
import { HttpNotificationServiceClient } from './modules/notifications/notification-client';
import { startOutboxDispatcherWorker } from './modules/notifications/outbox-worker';
import { startRefundWorker } from './modules/bookings/refund-worker';
import { HttpPaymentServiceClient } from './modules/bookings/payment-client';

const logger = pino({ level: env.LOG_LEVEL });
const telemetryPromise = startTelemetry({ serviceName: 'skycinema-core' });
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const seatEventBus = new SeatEventBus(db, env.REDIS_URL, {
  onError: (err, context) =>
    logger.warn(
      { err, context, code: 'SEAT_EVENT_BUS_ERROR' },
      'SeatEventBus listener error',
    ),
});
void seatEventBus.startListening();
const seatWebSocketRef: {
  current?: ReturnType<typeof createSeatWebSocketAdapter>;
} = {};

const reaper = startHoldReaperWorker({
  database: db,
  seatEventBus,
  intervalMs: 5000,
  onError: (err) =>
    logger.error({ err, code: 'HOLD_REAPER_ERROR' }, 'Hold reaper tick failed'),
});

const outbox =
  env.NOTIFICATION_API_BASE_URL &&
  env.NOTIFICATION_SERVICE_SECRET &&
  env.NOTIFICATION_SERVICE_SECRET.length >= 32
    ? startOutboxDispatcherWorker({
        database: db,
        client: new HttpNotificationServiceClient({
          baseUrl: env.NOTIFICATION_API_BASE_URL,
          secret: env.NOTIFICATION_SERVICE_SECRET,
        }),
        onError: (err) =>
          logger.error(
            { err, code: 'OUTBOX_WORKER_ERROR' },
            'Notification outbox tick failed',
          ),
      })
    : null;

const refunds = startRefundWorker({
  database: db,
  client: new HttpPaymentServiceClient({
    baseUrl: env.PAYMENT_API_BASE_URL,
    secret: env.PAYMENT_SERVICE_SECRET,
    timeoutMs: env.PAYMENT_REQUEST_TIMEOUT_MS,
  }),
  onError: () =>
    logger.error({ code: 'REFUND_WORKER_ERROR' }, 'Refund worker tick failed'),
});

const { app, setDraining, closeRateLimitStore } = createAppWithLifecycle({
  database: db,
  seatEventBus,
  onRedisError: (err) =>
    logger.error(
      { err, code: 'REDIS_RATE_LIMIT_ERROR' },
      'Redis rate-limit store error',
    ),
});

const server = startGracefulServer({
  app,
  service: 'core',
  port: env.PORT,
  logger,
  setDraining,
  onDrain: () => seatWebSocketRef.current?.close(),
  onShutdown: async () => {
    const telemetry = await telemetryPromise;
    await Promise.all([
      reaper.stop(),
      refunds.stop(),
      outbox?.stop() ?? Promise.resolve(),
      seatEventBus.stop(),
      closeRateLimitStore(),
      telemetry.shutdown(),
    ]);
    await db.destroy();
  },
});

seatWebSocketRef.current = createSeatWebSocketAdapter(
  server.server,
  seatEventBus,
  env.CORS_ORIGIN,
  logger,
  {
    trustProxyHops: env.TRUST_PROXY_HOPS,
    verifyShowtimeExists: async (showtimeId) => {
      if (!UUID_RE.test(showtimeId)) return false;
      const row = await db('showtimes').where({ id: showtimeId }).first('id');
      return Boolean(row);
    },
  },
);
