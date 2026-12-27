import {
  createBaseApp,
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
import { MomoClient } from './modules/momo/client';
import { createMomoService } from './modules/momo/service';

export function configuredMomoService() {
  if (
    !env.MOMO_PARTNER_CODE ||
    !env.MOMO_ACCESS_KEY ||
    !env.MOMO_SECRET_KEY ||
    !env.MOMO_IPN_URL
  )
    return null;
  return createMomoService({
    database: db,
    maxAttempts: env.PAYMENT_CALLBACK_MAX_ATTEMPTS,
    client: new MomoClient({
      partnerCode: env.MOMO_PARTNER_CODE,
      accessKey: env.MOMO_ACCESS_KEY,
      secretKey: env.MOMO_SECRET_KEY,
      ipnUrl: env.MOMO_IPN_URL,
      frontendUrl: env.PAYMENT_FRONTEND_URL,
      timeoutMs: env.MOMO_TIMEOUT_MS,
    }),
  });
}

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
    createPaymentRouter({
      secret: env.PAYMENT_SERVICE_SECRET,
      service: createPaymentService({
        database: db,
        frontendUrl: env.PAYMENT_FRONTEND_URL,
        provider: env.PAYMENT_GATEWAY,
        maxAttempts: env.PAYMENT_CALLBACK_MAX_ATTEMPTS,
      }),
    }),
  );
  const momo = configuredMomoService();
  if (momo) app.use('/api/v1/payments', momo.router);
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
