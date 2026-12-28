import {
  createBaseApp,
  requireServiceToken,
  createManagedRedisRateLimit,
} from '@skycinema/service-kit';
import type { Knex } from 'knex';
import { env } from './config';
import { db } from './db';
import { openapi } from './openapi';
import { createDemoEmailRouter } from './modules/demo-email/routes';
import { createDemoEmailService } from './modules/demo-email/service';
import { createDemoMailer } from './modules/demo-email/mailer';
import { createAuthEmailRouter } from './modules/auth-email/routes';
import { createAuthEmailService } from './modules/auth-email/service';
import { createAuthEmailMailer } from './modules/auth-email/mailer';
import { createNotificationEmailsRouter } from './modules/emails/routes';
import {
  createNotificationEmailService,
  createNotificationMailer,
} from './modules/emails/service';

export async function collectNotificationJobQueueDepth(database: Knex) {
  const row = await database('notification_jobs')
    .where('dispatch_mode', 'async')
    .whereIn('status', ['pending', 'retry_wait'])
    .count<{ count: string }[]>('* as count')
    .first();
  return [
    {
      name: 'notification_job_queue_depth',
      value: Number(row?.count ?? 0),
    },
  ];
}

export function createAppWithLifecycle(
  options: {
    onRedisError?: (err: unknown) => void;
    enableRedisRateLimit?: boolean;
  } = {},
) {
  const redisRateLimit =
    (options.enableRedisRateLimit ?? true) && env.REDIS_URL
      ? createManagedRedisRateLimit(env.REDIS_URL, {
          onError: options.onRedisError,
        })
      : null;
  const base = createBaseApp({
    service: 'notification',
    database: db,
    logLevel: env.LOG_LEVEL,
    corsOrigin: env.CORS_ORIGIN,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: env.RATE_LIMIT_MAX,
    ...(redisRateLimit
      ? { rateLimitStore: redisRateLimit.createStore('rl:notification:api:') }
      : {}),
    metricsToken: env.METRICS_TOKEN || undefined,
    enableApiDocs: env.ENABLE_API_DOCS,
    openapi: openapi as unknown as Record<string, unknown>,
    logRedactPaths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-api-key"]',
      'req.headers["x-service-secret"]',
      'req.headers["x-service-token"]',
      'req.headers["x-metrics-token"]',
      'res.headers["set-cookie"]',
    ],
  });
  const { app, metrics } = base;

  metrics.registerGaugeCollector(() => collectNotificationJobQueueDepth(db));

  if (env.DEMO_EMAIL_ENABLED === 'true')
    app.use(
      '/api/v1/demo-emails',
      createDemoEmailRouter({
        enabled: true,
        apiKey: env.DEMO_EMAIL_API_KEY,
        service: createDemoEmailService({
          database: db,
          encryptionKey: env.DEMO_PAYLOAD_KEY,
          sendMail: createDemoMailer({
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            from: env.SMTP_FROM,
          }),
        }),
      }),
    );
  app.use(
    '/api/v1/notifications/emails',
    requireServiceToken({
      mode: env.SERVICE_AUTH_MODE,
      publicKey: env.SERVICE_TOKEN_PUBLIC_KEY,
      audience: 'notification',
      scope: 'notifications:enqueue',
    }),
  );
  app.use(
    '/api/v1/internal/auth-emails',
    requireServiceToken({
      mode: env.SERVICE_AUTH_MODE,
      publicKey: env.SERVICE_TOKEN_PUBLIC_KEY,
      audience: 'notification',
      scope: 'auth-email:send',
    }),
  );
  const notificationPayloadKey =
    env.NOTIFICATION_PAYLOAD_KEY || env.DEMO_PAYLOAD_KEY;
  app.use(
    '/api/v1/notifications/emails',
    createNotificationEmailsRouter({
      serviceSecret: env.NOTIFICATION_SERVICE_SECRET,
      service:
        env.NOTIFICATION_SERVICE_SECRET.length >= 32 &&
        /^[a-f0-9]{64}$/i.test(notificationPayloadKey)
          ? createNotificationEmailService({
              database: db,
              encryptionKey: notificationPayloadKey,
              mailer: createNotificationMailer({
                host: env.SMTP_HOST,
                port: env.SMTP_PORT,
                from: env.SMTP_FROM,
                username: env.SMTP_USER,
                password: env.SMTP_PASSWORD,
              }),
            })
          : null,
    }),
  );
  app.use(
    '/api/v1/internal/auth-emails',
    createAuthEmailRouter({
      serviceToken: env.NOTIFICATION_SERVICE_TOKEN,
      service:
        env.NOTIFICATION_SERVICE_TOKEN.length >= 32 &&
        /^[a-f0-9]{64}$/i.test(
          env.NOTIFICATION_PAYLOAD_KEY || env.DEMO_PAYLOAD_KEY,
        )
          ? createAuthEmailService({
              database: db,
              encryptionKey:
                env.NOTIFICATION_PAYLOAD_KEY || env.DEMO_PAYLOAD_KEY,
              sendMail: createAuthEmailMailer({
                host: env.SMTP_HOST,
                port: env.SMTP_PORT,
                from: env.SMTP_FROM,
                username: env.SMTP_USER,
                password: env.SMTP_PASSWORD,
              }),
            })
          : null,
    }),
  );
  base.finish();
  return {
    ...base,
    closeRateLimitStore: () => redisRateLimit?.close() ?? Promise.resolve(),
  };
}

export function createApp(
  options: {
    onRedisError?: (err: unknown) => void;
    enableRedisRateLimit?: boolean;
  } = {},
) {
  return createAppWithLifecycle({ enableRedisRateLimit: false, ...options })
    .app;
}
