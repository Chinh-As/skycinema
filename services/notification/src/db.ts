import { createKnexPool } from '@skycinema/service-kit';
import { env } from './config';

export const db = createKnexPool({
  connection: env.DATABASE_URL,
  min: env.DB_POOL_MIN,
  max: env.DB_POOL_MAX,
  idleTimeoutMs: env.DB_IDLE_TIMEOUT_MS,
  acquireTimeoutMs: env.DB_ACQUIRE_TIMEOUT_MS,
  statementTimeoutMs: env.DB_STATEMENT_TIMEOUT_MS,
});
