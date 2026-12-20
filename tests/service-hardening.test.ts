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
  });

  it('serves /docs and /openapi.json when ENABLE_API_DOCS is true', async () => {
    vi.stubEnv('ENABLE_API_DOCS', 'true');
    const { createApp } = await load();
    const app = createApp();
    expect((await request(app).get('/openapi.json')).status).toBe(200);
    expect((await request(app).get('/docs/')).status).toBe(200);
  });

  it('returns 404 for /docs and /openapi.json when ENABLE_API_DOCS is false', async () => {
    vi.stubEnv('ENABLE_API_DOCS', 'false');
    const { createApp } = await load();
    const app = createApp();
    const openapi = await request(app).get('/openapi.json');
    expect(openapi.status).toBe(404);
    expect(openapi.body.error.code).toBe('NOT_FOUND');
    expect((await request(app).get('/docs/')).status).toBe(404);
  });
});
