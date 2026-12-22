import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const services = [
  ['core', () => import('../services/core/src/db')],
  ['payment', () => import('../services/payment/src/db')],
  ['notification', () => import('../services/notification/src/db')],
] as const;

describe.each(services)('%s Knex pool configuration', (_name, load) => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllEnvs());

  it('keeps the previous pool defaults', async () => {
    const { db } = await load();
    const { pool, acquireConnectionTimeout } = db.client.config;
    expect(pool.min).toBe(0);
    expect(pool.max).toBe(5);
    expect(pool.idleTimeoutMillis).toBe(30000);
    expect(acquireConnectionTimeout).toBe(60000);
    await db.destroy();
  });

  it('reads pool sizes, timeouts and statement timeout from env', async () => {
    vi.stubEnv('DB_POOL_MIN', '1');
    vi.stubEnv('DB_POOL_MAX', '12');
    vi.stubEnv('DB_ACQUIRE_TIMEOUT_MS', '7000');
    vi.stubEnv('DB_IDLE_TIMEOUT_MS', '9000');
    vi.stubEnv('DB_STATEMENT_TIMEOUT_MS', '1234');
    const { db } = await load();
    const { pool, acquireConnectionTimeout } = db.client.config;
    expect(pool.min).toBe(1);
    expect(pool.max).toBe(12);
    expect(pool.idleTimeoutMillis).toBe(9000);
    expect(acquireConnectionTimeout).toBe(7000);

    const query = vi.fn((_sql: string, cb: (err: Error | null) => void) =>
      cb(null),
    );
    const done = vi.fn();
    pool.afterCreate({ query }, done);
    expect(query.mock.calls[0][0]).toBe('SET statement_timeout TO 1234');
    expect(done).toHaveBeenCalledWith(null, { query });
    await db.destroy();
  });
});
