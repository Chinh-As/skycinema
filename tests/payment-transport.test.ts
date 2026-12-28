import { Writable } from 'node:stream';
import express from 'express';
import request from 'supertest';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { PAYMENT_LOG_REDACT_PATHS } from '../services/payment/src/logging';
import { createPaymentRouter } from '../services/payment/src/modules/transactions/routes';
import { openapi } from '../services/payment/src/openapi';

describe('Payment agreed transport', () => {
  it('redacts the new Core shared secret in real JSON logger output', () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, done) {
        chunks.push(String(chunk));
        done();
      },
    });
    const logger = pino({ redact: PAYMENT_LOG_REDACT_PATHS }, destination);
    const secret = 'test-secret-that-must-never-appear-in-logs';
    logger.info(
      {
        req: {
          headers: {
            'x-service-secret': secret,
            authorization: secret,
            cookie: secret,
          },
        },
        res: { headers: { 'set-cookie': secret } },
      },
      'request',
    );
    const output = chunks.join('');
    expect(output).not.toContain(secret);
    expect(JSON.parse(output).req.headers['x-service-secret']).toBe(
      '[Redacted]',
    );
    destination.end();
  });

  it('rejects the legacy header and publishes the agreed header in Swagger', async () => {
    const secret = 'test-core-payment-shared-secret-long-enough';
    const service = { create: vi.fn(), get: vi.fn() };
    const app = express();
    app.use('/transactions', createPaymentRouter({ secret, service }));
    const response = await request(app)
      .get('/transactions/00000000-0000-4000-8000-000000000801')
      .set('X-Service-Token', secret);
    expect(response.status).toBe(401);
    expect(service.get).not.toHaveBeenCalled();
    expect(
      openapi.components?.securitySchemes?.CoreServiceSecret,
    ).toMatchObject({ type: 'apiKey', in: 'header', name: 'X-Service-Secret' });
  });

  it('registers OpenAPI 3.1 component schemas without $schema and includes refund path', () => {
    expect(openapi.openapi).toBe('3.1.0');
    const schemas = openapi.components?.schemas as
      Record<string, Record<string, unknown>> | undefined;
    const expectedSchemaNames = [
      'PaymentCallbackPayload',
      'PaymentCallbackAck',
      'RefundCallbackPayload',
      'RefundCallbackAck',
    ];
    for (const name of expectedSchemaNames) {
      const schema = schemas?.[name];
      expect(schema).toBeTypeOf('object');
      expect(schema).not.toBeNull();
      expect(schema).not.toHaveProperty('$schema');
    }
    expect(openapi.webhooks?.paymentResult).toBeDefined();
    expect(
      openapi.paths?.['/api/v1/payments/transactions/{id}/refund']?.post,
    ).toBeDefined();
  });
});
