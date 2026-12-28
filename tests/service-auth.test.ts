import { generateKeyPairSync } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { SignJWT, importPKCS8 } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { HttpPaymentServiceClient } from '../services/core/src/modules/bookings/payment-client';
import {
  signServiceToken,
  verifyServiceToken,
  requireServiceToken,
  serviceRequestHeaders,
  serviceAuthFields,
  validateServiceAuthConfig,
} from '../packages/service-kit/src/service-auth';

const keys = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const now = new Date('2026-12-28T08:00:00Z');
const options = {
  publicKey: keys.publicKey,
  audience: 'payment' as const,
  scope: 'payments:create',
  now,
};
const sign = () =>
  signServiceToken({
    privateKey: keys.privateKey,
    audience: 'payment',
    scope: 'payments:create',
    now,
  });
afterEach(() => vi.unstubAllEnvs());

describe('Ed25519 service identity and authorization', () => {
  it('adds the correct signed scope to all four Core payment transports including simulation', async () => {
    vi.stubEnv('SERVICE_AUTH_MODE', 'ed25519');
    vi.stubEnv('SERVICE_TOKEN_PRIVATE_KEY', keys.privateKey);
    const scopes: string[] = [];
    const client = new HttpPaymentServiceClient({
      baseUrl: 'http://payment.local',
      secret: 's'.repeat(32),
      maxRetries: 0,
      fetchFn: vi.fn(async (_url, init) => {
        const token = new Headers(init?.headers).get('Authorization');
        expect(token).toMatch(/^Bearer /);
        const expected = [
          'payments:create',
          'payments:read',
          'payments:refund',
          'payments:simulate',
        ][scopes.length]!;
        const payload = await verifyServiceToken(token!.slice(7), {
          publicKey: keys.publicKey,
          audience: 'payment',
          scope: expected,
        });
        scopes.push(String(payload.scope));
        return new Response('{}', { status: 503 });
      }),
    });
    await expect(
      client.createTransaction({
        bookingRef: 'SKC-TEST-001',
        amountVnd: 75000,
        currency: 'VND',
        expiresAtIso: new Date(Date.now() + 60000).toISOString(),
        description: 'test',
        idempotencyKey: 'test-create-001',
      }),
    ).rejects.toThrow();
    await expect(client.getTransaction('payment-id')).rejects.toThrow();
    await expect(
      client.refundTransaction(
        'payment-id',
        { reason: 'booking_cancelled' },
        'refund-test-001',
      ),
    ).rejects.toThrow();
    await expect(
      client.simulateTransaction('payment-id', 'succeeded'),
    ).rejects.toThrow();
    expect(scopes).toEqual([
      'payments:create',
      'payments:read',
      'payments:refund',
      'payments:simulate',
    ]);
  });
  it('issues a Core identity with exact audience/scope and a 60-second lifetime', async () => {
    const payload = await verifyServiceToken(await sign(), options);
    expect(payload.sub).toBe('core');
    expect(payload.iss).toBe('skycinema-core');
    expect(payload.exp! - payload.iat!).toBe(60);
    expect(payload.jti).toBeTruthy();
  });
  it('separates payment and notification audiences', async () => {
    await expect(
      verifyServiceToken(await sign(), {
        ...options,
        audience: 'notification',
      }),
    ).rejects.toThrow();
  });
  it('requires the exact operation scope', async () => {
    await expect(
      verifyServiceToken(await sign(), {
        ...options,
        scope: 'payments:refund',
      }),
    ).rejects.toThrow();
  });
  it('accepts only the configured public key', async () => {
    const other = generateKeyPairSync('ed25519')
      .publicKey.export({ format: 'pem', type: 'spki' })
      .toString();
    await expect(
      verifyServiceToken(await sign(), { ...options, publicKey: other }),
    ).rejects.toThrow();
  });
  it('expires at the boundary and does not accept future-issued tokens', async () => {
    const token = await sign();
    await expect(
      verifyServiceToken(token, {
        ...options,
        now: new Date(now.getTime() + 60000),
      }),
    ).rejects.toThrow();
    await expect(
      verifyServiceToken(token, {
        ...options,
        now: new Date(now.getTime() - 1000),
      }),
    ).rejects.toThrow();
  });
  it('rejects a correctly signed token whose configured lifetime exceeds 60 seconds', async () => {
    const iat = Math.floor(now.getTime() / 1000);
    const token = await new SignJWT({ scope: 'payments:create' })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('skycinema-core')
      .setSubject('core')
      .setAudience('payment')
      .setJti('test-id')
      .setIssuedAt(iat)
      .setExpirationTime(iat + 120)
      .sign(await importPKCS8(keys.privateKey, 'EdDSA'));
    await expect(verifyServiceToken(token, options)).rejects.toThrow();
  });
  it('strict middleware refuses a shared secret without a JWT and accepts a signed caller', async () => {
    const app = express();
    app.use(
      requireServiceToken({
        mode: 'ed25519',
        publicKey: keys.publicKey,
        audience: 'payment',
        scope: 'payments:create',
      }),
    );
    app.post('/transactions', (_req, res) =>
      res.status(201).json({ ok: true }),
    );
    expect(
      (
        await request(app)
          .post('/transactions')
          .set('X-Service-Secret', 's'.repeat(32))
      ).status,
    ).toBe(401);
    const token = await signServiceToken({
      privateKey: keys.privateKey,
      audience: 'payment',
      scope: 'payments:create',
    });
    expect(
      (
        await request(app)
          .post('/transactions')
          .set('Authorization', 'Bearer ' + token)
      ).status,
    ).toBe(201);
    expect(
      (
        await request(app)
          .post('/transactions')
          .set('Authorization', 'Bearer invalid')
      ).status,
    ).toBe(401);
  });
  it('does not accept a token for refund on the create route', async () => {
    const app = express();
    app.use(
      requireServiceToken({
        mode: 'ed25519',
        publicKey: keys.publicKey,
        audience: 'payment',
        scope: 'payments:create',
      }),
    );
    app.post('/', (_req, res) => res.sendStatus(201));
    const token = await signServiceToken({
      privateKey: keys.privateKey,
      audience: 'payment',
      scope: 'payments:refund',
    });
    expect(
      (
        await request(app)
          .post('/')
          .set('Authorization', 'Bearer ' + token)
      ).status,
    ).toBe(401);
  });
  it('emits fresh tokens per attempt and keeps legacy rollout explicitly separate', async () => {
    vi.stubEnv('SERVICE_AUTH_MODE', 'ed25519');
    vi.stubEnv('SERVICE_TOKEN_PRIVATE_KEY', keys.privateKey);
    const first = await serviceRequestHeaders('payment', 'payments:create');
    const second = await serviceRequestHeaders('payment', 'payments:create');
    expect(first.Authorization).not.toBe(second.Authorization);
    vi.stubEnv('SERVICE_AUTH_MODE', 'legacy');
    expect(await serviceRequestHeaders('payment', 'payments:create')).toEqual(
      {},
    );
  });
  it('validates required Ed25519 key configuration without exposing key contents', () => {
    const schema = z
      .object(serviceAuthFields)
      .superRefine((v, ctx) => validateServiceAuthConfig(v, ctx, true));
    expect(schema.safeParse({ SERVICE_AUTH_MODE: 'ed25519' }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({
        SERVICE_AUTH_MODE: 'ed25519',
        SERVICE_TOKEN_PRIVATE_KEY: keys.privateKey,
      }).success,
    ).toBe(true);
  });
});
