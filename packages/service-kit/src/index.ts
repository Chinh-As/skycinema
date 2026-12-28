export {
  createBaseApp,
  setPublicCacheHeaders,
  type BaseAppHandle,
  type BaseAppOptions,
  type ErrorMapperResult,
} from './app';
export { AppError, isAppError } from './errors';
export { createMetricsRegistry, type MetricsRegistry } from './metrics';
export {
  createKnexPool,
  readKnexPoolStats,
  type KnexPoolOptions,
  type PoolMetricsSnapshot,
} from './pool';
export { startGracefulServer, type GracefulServerOptions } from './server';
export {
  createTraceContext,
  parseTraceparent,
  startTelemetry,
  tracePropagationMiddleware,
  type TelemetryHandle,
  type TelemetryOptions,
  type TraceContext,
} from './telemetry';
export { validateRequest, type RequestSchemas } from './validation';
export {
  createManagedRedisRateLimit,
  createRedisRateLimitStore,
  type ManagedRedisRateLimit,
  type RedisRateLimitOptions,
} from './redis';

export {
  serviceAuthFields,
  validateServiceAuthConfig,
  signServiceToken,
  verifyServiceToken,
  serviceRequestHeaders,
  requireServiceToken,
  paymentRequestScope,
} from './service-auth';

export { completeOpenApi } from './openapi';
