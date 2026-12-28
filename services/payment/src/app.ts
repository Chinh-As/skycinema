import {
  createBaseApp,
  requireServiceToken,
  paymentRequestScope,
  createManagedRedisRateLimit,
} from '@skycinema/service-kit';
import type { Knex } from 'knex';
import { env } from './config';
import { PAYMENT_LOG_REDACT_PATHS } from './logging';
import { db } from './db';
import { openapi } from './openapi';
import { createCallbackRouter } from './modules/callbacks/routes';
import { createPaymentCompletionService } from './modules/callbacks/service';
import { createPaymentRouter } from './modules/transactions/routes';
import { createPaymentService } from './modules/transactions/service';

export async function collectPaymentWebhookQueueDepth(database: Knex) {
  const row = await database('payment_webhook_events')
    .whereIn('delivery_status', ['pending', 'retry_wait'])
    .count<{ count: string }[]>('* as count')
    .first();
  return [
    {
      name: 'payment_webhook_queue_depth',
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
    service: 'payment',
    database: db,
    logLevel: env.LOG_LEVEL,
    corsOrigin: env.CORS_ORIGIN,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: env.RATE_LIMIT_MAX,
    ...(redisRateLimit
      ? { rateLimitStore: redisRateLimit.createStore('rl:payment:api:') }
      : {}),
    metricsToken: env.METRICS_TOKEN || undefined,
    enableApiDocs: env.ENABLE_API_DOCS,
    openapi: openapi as unknown as Record<string, unknown>,
    logRedactPaths: PAYMENT_LOG_REDACT_PATHS,
  });
  const { app, metrics } = base;

  metrics.registerGaugeCollector(() => collectPaymentWebhookQueueDepth(db));

  app.use(
    '/api/v1/payments/transactions',
    requireServiceToken({
      mode: env.SERVICE_AUTH_MODE,
      publicKey: env.SERVICE_TOKEN_PUBLIC_KEY,
      audience: 'payment',
      scope: paymentRequestScope,
    }),
  );
  app.use(
    '/api/v1/payments/transactions',
    createPaymentRouter({
      secret: env.PAYMENT_SERVICE_SECRET,
      service: createPaymentService({
        database: db,
        frontendUrl: env.PAYMENT_FRONTEND_URL,
        maxAttempts: env.PAYMENT_CALLBACK_MAX_ATTEMPTS,
      }),
    }),
  );
  app.use(
    '/api/v1/payments',
    createCallbackRouter({
      secret: env.PAYMENT_SERVICE_SECRET,
      simulationEnabled: env.PAYMENT_SIMULATION_ENABLED === 'true',
      service: createPaymentCompletionService({
        database: db,
        maxAttempts: env.PAYMENT_CALLBACK_MAX_ATTEMPTS,
      }),
    }),
  );
  // Simulation remains internal only; no public checkout or automatic refund.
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
