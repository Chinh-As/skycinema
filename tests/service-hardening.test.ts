import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const logError = vi.hoisted(() => vi.fn());

vi.mock('pino-http', () => ({
  default:
    () =>
    (
      req: {
        id?: string;
        log?: {
          error: typeof logError;
          info: ReturnType<typeof vi.fn>;
          warn: ReturnType<typeof vi.fn>;
        };
      },
      _res: unknown,
      next: () => void,
    ) => {
      req.id = 'test-request-id';
      req.log = { error: logError, info: vi.fn(), warn: vi.fn() };
      next();
    },
}));

const services = [
  ['core', () => import('../services/core/src/app')],
  ['payment', () => import('../services/payment/src/app')],
  ['notification', () => import('../services/notification/src/app')],
] as const;

describe.each(services)('%s service HTTP hardening', (_name, load) => {
  beforeEach(() => {
    vi.resetModules();
    logError.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('logs the error object together with the status code', async () => {
    const { createApp } = await load();
    const res = await request(createApp())
      .post('/api/v1/missing')
      .set('Content-Type', 'application/json')
      .send('{');
    expect(res.status).toBe(400);
    expect(logError).toHaveBeenCalledTimes(1);
    const [fields, message] = logError.mock.calls[0];
    expect(message).toBe('Request failed');
    expect(fields.code).toBe(400);
    expect(fields.err).toBeInstanceOf(SyntaxError);
  }, 15_000);

  it('serves /docs and /openapi.json when ENABLE_API_DOCS is true', async () => {
    vi.stubEnv('ENABLE_API_DOCS', 'true');
    const { createApp } = await load();
    const app = createApp();
    expect((await request(app).get('/openapi.json')).status).toBe(200);
    expect((await request(app).get('/docs/')).status).toBe(200);
  }, 15_000);

  it('returns 404 for /docs and /openapi.json when ENABLE_API_DOCS is false', async () => {
    vi.stubEnv('ENABLE_API_DOCS', 'false');
    const { createApp } = await load();
    const app = createApp();
    const openapi = await request(app).get('/openapi.json');
    expect(openapi.status).toBe(404);
    expect(openapi.body.error.code).toBe('NOT_FOUND');
    expect((await request(app).get('/docs/')).status).toBe(404);
  }, 15_000);
});

describe('rate-limit store fail-open hardening', () => {
  it('fails open on /api routes when the rate-limit store throws', async () => {
    const { createBaseApp } = await import('@skycinema/service-kit');
    const failingStore = {
      increment: vi.fn().mockRejectedValue(new Error('ClientClosedError')),
      decrement: vi.fn().mockResolvedValue(undefined),
      resetKey: vi.fn().mockResolvedValue(undefined),
    };
    const base = createBaseApp({
      service: 'test-service',
      database: { raw: vi.fn().mockResolvedValue(1) } as never,
      logLevel: 'silent',
      corsOrigin: 'http://localhost:5173',
      trustProxyHops: 0,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 10,
      rateLimitStore: failingStore,
    });
    base.finish();

    const res = await request(base.app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(failingStore.increment).toHaveBeenCalledTimes(1);
  });

  it('fails open on bookings lookup limiter when lookupRateLimitStore throws', async () => {
    const express = (await import('express')).default;
    const { createBookingsRouter } =
      await import('../services/core/src/modules/bookings/bookings.router');
    const { BookingsError } =
      await import('../services/core/src/modules/bookings/bookings.errors');
    const failingStore = {
      increment: vi.fn().mockRejectedValue(new Error('ClientClosedError')),
      decrement: vi.fn().mockResolvedValue(undefined),
      resetKey: vi.fn().mockResolvedValue(undefined),
    };
    const app = express();
    app.use(express.json());
    app.use(
      '/api/v1',
      createBookingsRouter(
        {
          lookupGuestBooking: vi
            .fn()
            .mockRejectedValue(
              new BookingsError(404, 'BOOKING_NOT_FOUND', 'Not found'),
            ),
        } as never,
        { lookupRateLimitStore: failingStore },
      ),
    );
    app.use(
      (
        err: { status?: number; code?: string },
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction,
      ) => {
        res.status(err.status ?? 500).json({ error: { code: err.code } });
      },
    );

    const res = await request(app).post('/api/v1/bookings/lookup').send({
      bookingCode: 'SKC-20261224-ABCDEFGH',
      email: 'guest@skycinema.vn',
    });
    expect(res.status).toBe(404);
    expect(failingStore.increment).toHaveBeenCalledTimes(1);
  });
});

describe('notification emails unconfigured guard', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 503 NOTIFICATION_NOT_CONFIGURED from router when serviceSecret or service is missing', async () => {
    const express = (await import('express')).default;
    const { createNotificationEmailsRouter } =
      await import('../services/notification/src/modules/emails/routes');
    const app = express();
    app.use(express.json());
    app.use(
      '/api/v1/notifications/emails',
      createNotificationEmailsRouter({
        serviceSecret: '',
        service: null,
      }),
    );

    const res = await request(app)
      .post('/api/v1/notifications/emails')
      .send({});
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('NOTIFICATION_NOT_CONFIGURED');
  });

  it('mounts /api/v1/notifications/emails with 503 in notification app when unconfigured', async () => {
    vi.stubEnv('DEMO_EMAIL_ENABLED', 'false');
    vi.stubEnv('NOTIFICATION_SERVICE_TOKEN', '');
    vi.stubEnv('NOTIFICATION_SERVICE_SECRET', '');
    vi.stubEnv('NOTIFICATION_PAYLOAD_KEY', '');
    vi.stubEnv('DEMO_PAYLOAD_KEY', '');
    const { createApp } = await import('../services/notification/src/app');
    const res = await request(createApp())
      .post('/api/v1/notifications/emails')
      .send({});
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('NOTIFICATION_NOT_CONFIGURED');
  });
});
