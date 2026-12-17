import type { AddressInfo } from 'node:net';
import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import {
  authEmailHeadersSchema,
  authEmailRequestSchema,
  type AuthEmailResponse,
} from '@skycinema/contracts';
import { createApp as createCoreApp } from '../services/core/src/app';
import {
  createAuthEmailDispatcher,
  type AuthRepository,
} from '../services/core/src/modules/auth';
import { createApp as createNotificationApp } from '../services/notification/src/app';
import { createAuthEmailRouter } from '../services/notification/src/modules/auth-email/routes';
import {
  AuthEmailError,
  authEmailRequestHash,
} from '../services/notification/src/modules/auth-email/service';
import { renderAuthEmail } from '../services/notification/src/modules/auth-email/template';

const SERVICE_TOKEN = 'local-notification-service-token-change-me';

const sampleResponse: AuthEmailResponse = {
  data: {
    id: '00000000-0000-4000-8000-000000000801',
    status: 'sent',
    attemptCount: 1,
    createdAt: '2026-12-13T00:00:00.000Z',
    sentAt: '2026-12-13T00:00:01.000Z',
  },
};

const samplePayload = {
  template: 'verify_email' as const,
  userId: '00000000-0000-4000-8000-000000000004',
  email: 'customer@skycinema.demo',
  fullName: 'Nguyễn Lê Đức Nhật',
  actionUrl: 'http://localhost:5173/verify-email?token=verify_token_sample',
  expiresAt: '2026-12-14T00:00:00.000Z',
};

function setup(configured = true) {
  const service = {
    get: vi.fn(async () => sampleResponse),
    send: vi.fn(async () => ({
      fresh: true,
      failed: false,
      deliveryUncertain: false,
      response: sampleResponse,
    })),
  };
  const app = express();
  app.use((req, _res, next) => {
    req.id = 'req-auth-email-test';
    next();
  });
  app.use(express.json());
  app.use(
    '/api/v1/internal/auth-emails',
    createAuthEmailRouter({
      serviceToken: configured ? SERVICE_TOKEN : '',
      service: configured ? service : null,
    }),
  );
  return { app, service };
}

describe('Internal auth email contracts and templates', () => {
  it('validates and rejects invalid templates, emails, or non-http actionUrls', () => {
    expect(authEmailRequestSchema.parse(samplePayload).email).toBe(
      samplePayload.email,
    );
    expect(
      authEmailHeadersSchema.safeParse({ 'idempotency-key': 'verify_001' })
        .success,
    ).toBe(true);

    expect(
      authEmailRequestSchema.safeParse({
        ...samplePayload,
        actionUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);

    expect(
      authEmailRequestSchema.safeParse({
        ...samplePayload,
        html: '<p>override</p>',
      }).success,
    ).toBe(false);
  });

  it('renders Vietnamese verification and reset templates with escaped untrusted fields', () => {
    const verifyMail = renderAuthEmail({
      template: 'verify_email',
      fullName: '<script>alert(1)</script>',
      actionUrl: samplePayload.actionUrl,
      expiresAt: samplePayload.expiresAt,
    });
    expect(verifyMail.subject).toContain('Xác thực địa chỉ email');
    expect(verifyMail.html).not.toContain('<script>');
    expect(verifyMail.html).toContain('&lt;script&gt;');
    expect(verifyMail.text).toContain(samplePayload.actionUrl);

    const resetMail = renderAuthEmail({
      template: 'reset_password',
      fullName: 'Đức Nhật',
      actionUrl: 'http://localhost:5173/reset-password?token=reset_sample',
      expiresAt: samplePayload.expiresAt,
    });
    expect(resetMail.subject).toContain('đặt lại mật khẩu');
    expect(resetMail.html).toContain('Đặt lại mật khẩu');
    expect(resetMail.text).toContain('reset_sample');
  });

  it('produces stable normalized hashes for idempotency checks', () => {
    expect(authEmailRequestHash(samplePayload)).toBe(
      authEmailRequestHash({
        ...samplePayload,
        email: '  CUSTOMER@SKYCINEMA.DEMO ',
      }),
    );
    expect(
      authEmailRequestHash({ ...samplePayload, template: 'reset_password' }),
    ).not.toBe(authEmailRequestHash(samplePayload));
  });
});

describe('Internal auth email HTTP API', () => {
  it('returns 503 when internal auth email configuration is missing', async () => {
    const { app, service } = setup(false);
    const res = await request(app)
      .post('/api/v1/internal/auth-emails')
      .send(samplePayload);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('EMAIL_SERVICE_UNAVAILABLE');
    expect(service.send).not.toHaveBeenCalled();
  });

  it('requires valid X-Service-Token header', async () => {
    const { app, service } = setup();
    expect(
      (
        await request(app)
          .post('/api/v1/internal/auth-emails')
          .send(samplePayload)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/internal/auth-emails')
          .set('X-Service-Token', 'wrong-token')
          .send(samplePayload)
      ).status,
    ).toBe(401);
    expect(service.send).not.toHaveBeenCalled();
  });

  it('validates body and Idempotency-Key before dispatching', async () => {
    const { app, service } = setup();
    const missingHeader = await request(app)
      .post('/api/v1/internal/auth-emails')
      .set('X-Service-Token', SERVICE_TOKEN)
      .send(samplePayload);
    expect(missingHeader.status).toBe(400);

    const invalidBody = await request(app)
      .post('/api/v1/internal/auth-emails')
      .set('X-Service-Token', SERVICE_TOKEN)
      .set('Idempotency-Key', 'verify_token_001')
      .send({ ...samplePayload, email: 'invalid-email' });
    expect(invalidBody.status).toBe(400);
    expect(service.send).not.toHaveBeenCalled();
  });

  it('returns 201 on fresh send, 200 on replay, 409 on conflict, and 502 on SMTP failure', async () => {
    const { app, service } = setup();

    const created = await request(app)
      .post('/api/v1/internal/auth-emails')
      .set('X-Service-Token', SERVICE_TOKEN)
      .set('Idempotency-Key', 'verify_token_001')
      .send(samplePayload);
    expect(created.status).toBe(201);
    expect(created.body).toEqual(sampleResponse);
    expect(JSON.stringify(created.body)).not.toContain(samplePayload.email);

    service.send.mockResolvedValueOnce({
      fresh: false,
      failed: false,
      deliveryUncertain: false,
      response: sampleResponse,
    });
    const replay = await request(app)
      .post('/api/v1/internal/auth-emails')
      .set('X-Service-Token', SERVICE_TOKEN)
      .set('Idempotency-Key', 'verify_token_001')
      .send(samplePayload);
    expect(replay.status).toBe(200);

    service.send.mockRejectedValueOnce(
      new AuthEmailError(409, 'IDEMPOTENCY_CONFLICT', 'Conflict'),
    );
    const conflict = await request(app)
      .post('/api/v1/internal/auth-emails')
      .set('X-Service-Token', SERVICE_TOKEN)
      .set('Idempotency-Key', 'verify_token_001')
      .send(samplePayload);
    expect(conflict.status).toBe(409);

    service.send.mockResolvedValueOnce({
      fresh: true,
      failed: true,
      deliveryUncertain: false,
      response: { data: { ...sampleResponse.data, status: 'failed' } },
    });
    const failed = await request(app)
      .post('/api/v1/internal/auth-emails')
      .set('X-Service-Token', SERVICE_TOKEN)
      .set('Idempotency-Key', 'verify_token_002')
      .send(samplePayload);
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe('EMAIL_SEND_FAILED');
    expect(failed.body.error.details.deliveryUncertain).toBe(false);
    expect(failed.body.data.id).toBe(sampleResponse.data.id);

    service.send.mockResolvedValueOnce({
      fresh: true,
      failed: true,
      deliveryUncertain: true,
      response: { data: { ...sampleResponse.data, status: 'failed' } },
    });
    const uncertainFailed = await request(app)
      .post('/api/v1/internal/auth-emails')
      .set('X-Service-Token', SERVICE_TOKEN)
      .set('Idempotency-Key', 'verify_token_003')
      .send(samplePayload);
    expect(uncertainFailed.status).toBe(502);
    expect(uncertainFailed.body.error.code).toBe('EMAIL_SEND_FAILED');
    expect(uncertainFailed.body.error.details.deliveryUncertain).toBe(true);
  });

  it('exposes /api/v1/internal/auth-emails and ServiceToken in Notification OpenAPI', async () => {
    const res = await request(createNotificationApp()).get('/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.components.securitySchemes.ServiceToken).toBeDefined();
    expect(res.body.paths['/api/v1/internal/auth-emails']?.post).toBeDefined();
  });

  it('completes real HTTP Core -> Notification auth-email roundtrip and rolls back on 502', async () => {
    const { app: notificationApp, service } = setup();
    const server = notificationApp.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));

    try {
      const { port } = server.address() as AddressInfo;
      const users = new Map<
        string,
        { id: string; email: string; status: 'pending_verification' }
      >();
      const repo = {
        findByEmail: vi.fn(async (email: string) => {
          for (const u of users.values()) {
            if (u.email === email) return u;
          }
          return null;
        }),
        createUser: vi.fn(
          async (input: { email: string; fullName: string }) => {
            const created = {
              id: '00000000-0000-4000-8000-000000000901',
              email: input.email,
              passwordHash: 'hash',
              fullName: input.fullName,
              phone: null,
              role: 'customer',
              status: 'pending_verification' as const,
              cinemaIds: [],
              emailVerifiedAt: null,
              lockedAt: null,
              lockedReason: null,
              lastLoginAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            users.set(created.id, {
              id: created.id,
              email: created.email,
              status: created.status,
            });
            return created;
          },
        ),
        revokeActiveActionTokens: vi.fn(async () => undefined),
        createActionToken: vi.fn(async () => ({
          id: '00000000-0000-4000-8000-000000000902',
        })),
        deleteUnverifiedUser: vi.fn(async (id: string) => {
          users.delete(id);
        }),
      } as unknown as AuthRepository;

      const coreApp = createCoreApp({
        authRepository: repo,
        authEmailDispatcher: createAuthEmailDispatcher({
          apiUrl: `http://127.0.0.1:${port}/api/v1`,
          serviceToken: SERVICE_TOKEN,
        }),
      });

      const okRes = await request(coreApp).post('/api/v1/auth/register').send({
        fullName: 'Nguyen Roundtrip',
        email: 'roundtrip@skycinema.demo',
        password: 'Password1!',
      });
      expect(okRes.status).toBe(201);
      expect(service.send).toHaveBeenCalledTimes(1);
      expect(service.send).toHaveBeenCalledWith(
        expect.objectContaining({
          template: 'verify_email',
          email: 'roundtrip@skycinema.demo',
          fullName: 'Nguyen Roundtrip',
        }),
        'verify_00000000-0000-4000-8000-000000000902',
      );

      service.send.mockResolvedValueOnce({
        fresh: true,
        failed: true,
        deliveryUncertain: false,
        response: { data: { ...sampleResponse.data, status: 'failed' } },
      });
      const failRes = await request(coreApp)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Nguyen Fail',
          email: 'failroundtrip@skycinema.demo',
          password: 'Password1!',
        });
      expect(failRes.status).toBe(502);
      expect(failRes.body.error.code).toBe('EMAIL_DELIVERY_FAILED');
      expect(users.has('00000000-0000-4000-8000-000000000901')).toBe(false);

      service.send.mockResolvedValueOnce({
        fresh: true,
        failed: true,
        deliveryUncertain: true,
        response: { data: { ...sampleResponse.data, status: 'failed' } },
      });
      const uncertainRes = await request(coreApp)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Nguyen Timeout',
          email: 'timeoutroundtrip@skycinema.demo',
          password: 'Password1!',
        });
      expect(uncertainRes.status).toBe(502);
      expect(uncertainRes.body.error.code).toBe('EMAIL_DELIVERY_UNCERTAIN');
      expect(users.has('00000000-0000-4000-8000-000000000901')).toBe(true);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});
