import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Knex } from 'knex';
import {
  AppError,
  createBaseApp,
  createManagedRedisRateLimit,
  createTraceContext,
  parseTraceparent,
  setPublicCacheHeaders,
  validateRequest,
} from '@skycinema/service-kit';

const redisMock = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock('redis', () => ({
  createClient: redisMock.createClient,
}));

function createFakeDb(healthy = true): Knex {
  return {
    raw: vi.fn(async () => {
      if (!healthy) throw new Error('db down');
      return { rows: [{ '?column?': 1 }] };
    }),
    client: {
      pool: {
        numUsed: () => 2,
        numFree: () => 5,
        numPendingAcquires: () => 1,
        numPendingCreates: () => 0,
      },
    },
  } as unknown as Knex;
}

describe('@skycinema/service-kit', () => {
  it('handles health, ready, graceful 503 drain, and DB failure', async () => {
    const base = createBaseApp({
      service: 'test-svc',
      database: createFakeDb(true),
      logLevel: 'silent',
      corsOrigin: 'http://localhost:5173',
      trustProxyHops: 0,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 100,
    });
    base.finish();

    const health = await request(base.app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.data).toEqual({ service: 'test-svc', status: 'ok' });

    const ready = await request(base.app).get('/api/v1/ready');
    expect(ready.status).toBe(200);

    base.setDraining(true);
    const draining = await request(base.app).get('/api/v1/ready');
    expect(draining.status).toBe(503);
    expect(draining.body.error.code).toBe('DRAINING');

    const downBase = createBaseApp({
      service: 'test-svc',
      database: createFakeDb(false),
      logLevel: 'silent',
      corsOrigin: 'http://localhost:5173',
      trustProxyHops: 0,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 100,
    });
    downBase.finish();
    const downReady = await request(downBase.app).get('/api/v1/ready');
    expect(downReady.status).toBe(503);
    expect(downReady.body.error.code).toBe('NOT_READY');
  });

  it('enforces configurable rate limiting and X-Request-Id + traceparent propagation', async () => {
    const base = createBaseApp({
      service: 'rl-svc',
      database: createFakeDb(true),
      logLevel: 'silent',
      corsOrigin: 'http://localhost:5173',
      trustProxyHops: 0,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 2,
    });
    base.finish();

    const incomingTrace =
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const r1 = await request(base.app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'req-custom-1')
      .set('traceparent', incomingTrace);
    expect(r1.status).toBe(200);
    expect(r1.headers['x-request-id']).toBe('req-custom-1');
    const propagated = parseTraceparent(String(r1.headers['traceparent']));
    expect(propagated?.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(propagated?.spanId).not.toBe('00f067aa0ba902b7');

    const r2 = await request(base.app).get('/api/v1/health');
    expect(r2.status).toBe(200);
    const r3 = await request(base.app).get('/api/v1/health');
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMITED');
  });

  it('validates requests, maps AppError, sets public cache headers, and gates API docs', async () => {
    const base = createBaseApp({
      service: 'catalog-svc',
      database: createFakeDb(true),
      logLevel: 'silent',
      corsOrigin: 'http://localhost:5173',
      trustProxyHops: 0,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 100,
      enableApiDocs: false,
      openapi: { openapi: '3.1.0', info: { title: 'Test', version: '1.0.0' } },
    });

    base.app.get('/api/v1/public', (_req, res) => {
      setPublicCacheHeaders(res, 60, 300);
      res.json({ ok: true });
    });
    base.app.post(
      '/api/v1/items',
      validateRequest({
        body: z.object({ count: z.number().int().positive() }),
      }),
      (req, res) => {
        if (req.body.count === 99) {
          throw new AppError(409, 'CONFLICT', 'Đã tồn tại');
        }
        res.status(201).json({ count: req.body.count });
      },
    );
    base.finish();

    const pub = await request(base.app).get('/api/v1/public');
    expect(pub.status).toBe(200);
    expect(pub.headers['cache-control']).toBe(
      'public, max-age=60, stale-while-revalidate=300',
    );

    const bad = await request(base.app)
      .post('/api/v1/items')
      .send({ count: -1 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const conflict = await request(base.app)
      .post('/api/v1/items')
      .send({ count: 99 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('CONFLICT');

    expect((await request(base.app).get('/openapi.json')).status).toBe(404);
  });

  it('persists validated Express 5 query defaults and coercions', async () => {
    const base = createBaseApp({
      service: 'query-svc',
      database: createFakeDb(true),
      logLevel: 'silent',
      corsOrigin: 'http://localhost:5173',
      trustProxyHops: 0,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 100,
    });
    base.app.get(
      '/api/v1/search',
      validateRequest({
        query: z.object({
          page: z.coerce.number().int().positive().default(1),
          search: z.string().trim().optional(),
        }),
      }),
      (req, res) => {
        res.json({ query: req.query });
      },
    );
    base.finish();

    const defaults = await request(base.app).get('/api/v1/search');
    expect(defaults.status).toBe(200);
    expect(defaults.body.query).toEqual({ page: 1 });

    const coerced = await request(base.app).get(
      '/api/v1/search?page=3&search=%20abc%20',
    );
    expect(coerced.status).toBe(200);
    expect(coerced.body.query).toEqual({ page: 3, search: 'abc' });

    const invalid = await request(base.app).get('/api/v1/search?page=0');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('exposes Prometheus /metrics including pool and custom domain gauges with optional token', async () => {
    const base = createBaseApp({
      service: 'metrics-svc',
      database: createFakeDb(true),
      logLevel: 'silent',
      corsOrigin: 'http://localhost:5173',
      trustProxyHops: 0,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 100,
      metricsToken: 'secret-token',
    });
    base.metrics.registerGaugeCollector(() => [
      { name: 'active_seat_holds', value: 7 },
    ]);
    base.finish();

    await request(base.app).get('/api/v1/health');

    const unauth = await request(base.app).get('/metrics');
    expect(unauth.status).toBe(401);

    const res = await request(base.app)
      .get('/metrics')
      .set('x-metrics-token', 'secret-token');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain('http_requests_total');
    expect(res.text).toContain('http_request_duration_seconds_bucket');
    expect(res.text).toContain('db_pool_connections');
    expect(res.text).toContain('active_seat_holds');
  });

  it('generates valid traceparent when incoming header is invalid', () => {
    expect(parseTraceparent('invalid')).toBeNull();
    expect(
      parseTraceparent(
        '00-00000000000000000000000000000000-00f067aa0ba902b7-01',
      ),
    ).toBeNull();
    const ctx = createTraceContext('invalid');
    expect(parseTraceparent(ctx.traceparent)).not.toBeNull();
  });

  it('manages Redis rate-limit errors, prefixed stores, and shutdown', async () => {
    const listeners = new Map<string, (err: unknown) => void>();
    const client = {
      on: vi.fn((event: string, cb: (err: unknown) => void) => {
        listeners.set(event, cb);
      }),
      connect: vi.fn().mockResolvedValue(undefined),
      sendCommand: vi.fn().mockResolvedValue('script-sha'),
      quit: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      isOpen: true,
    };
    redisMock.createClient.mockReturnValue(client);
    const onError = vi.fn();
    const managed = createManagedRedisRateLimit('redis://localhost:6379', {
      onError,
    });

    expect(redisMock.createClient).toHaveBeenCalledWith({
      url: 'redis://localhost:6379',
    });
    expect(client.on).toHaveBeenCalledWith('error', expect.any(Function));
    listeners.get('error')?.(new Error('redis down'));
    expect(onError).toHaveBeenCalledTimes(1);

    const storeA = managed.createStore('rl:custom:a:') as unknown as {
      prefix: string;
    };
    const storeB = managed.createStore('rl:custom:b:') as unknown as {
      prefix: string;
    };
    expect(storeA.prefix).toBe('rl:custom:a:');
    expect(storeB.prefix).toBe('rl:custom:b:');
    expect(storeA).not.toBe(storeB);
    expect(redisMock.createClient).toHaveBeenCalledTimes(1);

    await managed.close();
    expect(client.quit).toHaveBeenCalledTimes(1);
  });
});
