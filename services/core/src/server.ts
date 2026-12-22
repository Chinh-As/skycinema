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

const logger = pino({ level: env.LOG_LEVEL });
const telemetryPromise = startTelemetry({ serviceName: 'skycinema-core' });

const seatEventBus = new SeatEventBus(db, env.REDIS_URL);
void seatEventBus.startListening();
const seatWebSocketRef: {
  current?: ReturnType<typeof createSeatWebSocketAdapter>;
} = {};

const reaper = startHoldReaperWorker({
  database: db,
  seatEventBus,
  intervalMs: 5000,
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
      })
    : null;

const { app, setDraining } = createAppWithLifecycle({
  database: db,
  seatEventBus,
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
      outbox?.stop() ?? Promise.resolve(),
      seatEventBus.stop(),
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
);
