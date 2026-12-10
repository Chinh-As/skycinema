import express from 'express';
import type { DemoEmailResponse } from '@skycinema/contracts';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { createDecipheriv } from 'node:crypto';
import { demoEmailRequestSchema } from '@skycinema/contracts';
import { createDemoEmailRouter } from '../services/notification/src/modules/demo-email/routes';
import { DemoEmailError } from '../services/notification/src/modules/demo-email/service';
import {
  renderDemoEmail,
  escapeHtml,
} from '../services/notification/src/modules/demo-email/template';
import {
  matchesApiKey,
  requestHash,
  sealPayload,
} from '../services/notification/src/modules/demo-email/security';
const key = 'local-demo-notification-key-change-me';
const response: DemoEmailResponse = {
  data: {
    id: '00000000-0000-4000-8000-000000000702',
    status: 'sent' as const,
    attemptCount: 1,
    createdAt: '2026-12-07T00:00:00.000Z',
    sentAt: '2026-12-07T00:00:01.000Z',
  },
};
const input = { email: 'demo@example.test', fullName: 'Nguyễn Trung Chính' };
function setup(enabled = true) {
  const service = {
    send: vi.fn(async () => ({ fresh: true, failed: false, response })),
    get: vi.fn(async (): Promise<DemoEmailResponse | null> => response),
  };
  const app = express();
  app.use(express.json());
  app.use('/demo', createDemoEmailRouter({ enabled, apiKey: key, service }));
  return { app, service };
}
describe('Demo mail template and security', () => {
  it('validates and trims demo input', () => {
    expect(
      demoEmailRequestSchema.parse({
        email: ' demo@example.test ',
        fullName: ' Chính ',
      }),
    ).toEqual({ email: input.email, fullName: 'Chính' });
  });
  it('rejects invalid email and caller-defined HTML', () => {
    expect(
      demoEmailRequestSchema.safeParse({ email: 'invalid', fullName: 'A' })
        .success,
    ).toBe(false);
    expect(
      demoEmailRequestSchema.safeParse({ ...input, html: '<script/>' }).success,
    ).toBe(false);
  });
  it('escapes all HTML delimiters in untrusted names', () => {
    expect(escapeHtml(String.fromCharCode(60, 62, 38, 34, 39))).toBe(
      '&lt;&gt;&amp;&quot;&#39;',
    );
    expect(renderDemoEmail('<script>alert(1)</script>').html).not.toContain(
      '<script>',
    );
  });
  it('includes Vietnamese text and marks email as demo', () => {
    const email = renderDemoEmail(input.fullName);
    expect(email.text).toContain(input.fullName);
    expect(email.subject).toContain('thử nghiệm');
    expect(email.html).toContain('không phải vé');
  });
  it('compares API keys without accepting empty or mismatched keys', () => {
    expect(matchesApiKey(key, key)).toBe(true);
    expect(matchesApiKey(undefined, key)).toBe(false);
    expect(matchesApiKey('', key)).toBe(false);
    expect(matchesApiKey('wrong', key)).toBe(false);
  });
  it('hashes stable normalized business data', () => {
    expect(requestHash(input.email, input.fullName)).toBe(
      requestHash(input.email, input.fullName),
    );
    expect(requestHash(input.email, 'other')).not.toBe(
      requestHash(input.email, input.fullName),
    );
  });
  it('encrypts payload with fresh nonces and authenticates roundtrip', () => {
    const encryptionKey = 'ab'.repeat(32),
      data = { fullName: input.fullName };
    const encrypted = sealPayload(data, encryptionKey);
    expect(encrypted).not.toContain(input.fullName);
    expect(encrypted).not.toBe(sealPayload(data, encryptionKey));
    const envelope = JSON.parse(encrypted);
    const decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(encryptionKey, 'hex'),
      Buffer.from(envelope.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    expect(
      JSON.parse(
        Buffer.concat([
          decipher.update(Buffer.from(envelope.data, 'base64')),
          decipher.final(),
        ]).toString(),
      ),
    ).toEqual(data);
  });
});
describe('Demo email HTTP', () => {
  it('is disabled unless opted in', async () => {
    const { app, service } = setup(false);
    expect((await request(app).post('/demo').send(input)).status).toBe(404);
    expect(service.send).not.toHaveBeenCalled();
  });
  it('requires API key', async () => {
    const { app, service } = setup();
    expect((await request(app).post('/demo').send(input)).status).toBe(401);
    expect(service.send).not.toHaveBeenCalled();
  });
  it('rejects missing idempotency key or invalid email', async () => {
    const { app, service } = setup();
    expect(
      (await request(app).post('/demo').set('X-API-Key', key).send(input))
        .status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/demo')
          .set('X-API-Key', key)
          .set('Idempotency-Key', 'demo-001')
          .send({ ...input, email: 'bad' })
      ).status,
    ).toBe(400);
    expect(service.send).not.toHaveBeenCalled();
  });
  it('returns 201 without leaking recipient or encrypted payload', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/demo')
      .set('X-API-Key', key)
      .set('Idempotency-Key', 'demo-001')
      .send(input);
    expect(res.status).toBe(201);
    expect(res.body).toEqual(response);
    expect(JSON.stringify(res.body)).not.toContain(input.email);
  });
  it('returns 200 for duplicate without a new send', async () => {
    const { app, service } = setup();
    service.send.mockResolvedValue({ fresh: false, failed: false, response });
    expect(
      (
        await request(app)
          .post('/demo')
          .set('X-API-Key', key)
          .set('Idempotency-Key', 'demo-001')
          .send(input)
      ).status,
    ).toBe(200);
  });
  it('returns 409 for changed request with reused key', async () => {
    const { app, service } = setup();
    service.send.mockRejectedValue(
      new DemoEmailError(409, 'IDEMPOTENCY_CONFLICT', 'Conflict'),
    );
    expect(
      (
        await request(app)
          .post('/demo')
          .set('X-API-Key', key)
          .set('Idempotency-Key', 'demo-001')
          .send(input)
      ).status,
    ).toBe(409);
  });
  it('reports SMTP failure with a job ID for inspection', async () => {
    const { app, service } = setup();
    service.send.mockResolvedValue({
      fresh: true,
      failed: true,
      response: { data: { ...response.data, status: 'failed' } },
    });
    const res = await request(app)
      .post('/demo')
      .set('X-API-Key', key)
      .set('Idempotency-Key', 'demo-001')
      .send(input);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('EMAIL_SEND_FAILED');
    expect(res.body.data.id).toBe(response.data.id);
  });
  it('validates IDs and protects status reads', async () => {
    const { app } = setup();
    expect((await request(app).get('/demo/' + response.data.id)).status).toBe(
      401,
    );
    expect(
      (await request(app).get('/demo/bad').set('X-API-Key', key)).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get('/demo/' + response.data.id)
          .set('X-API-Key', key)
      ).body,
    ).toEqual(response);
  });
  it('returns 404 when no matching local-demo job exists', async () => {
    const { app, service } = setup();
    service.get.mockResolvedValueOnce(null);
    expect(
      (
        await request(app)
          .get('/demo/' + response.data.id)
          .set('X-API-Key', key)
      ).status,
    ).toBe(404);
  });
});
