import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  healthSchema,
  demoEmailRequestSchema,
  demoEmailResponseSchema,
} from '@skycinema/contracts';
extendZodWithOpenApi(z);
const registry = new OpenAPIRegistry();
registry.registerPath({
  method: 'get',
  path: '/api/v1/health',
  summary: 'Liveness',
  responses: {
    200: {
      description: 'Service running',
      content: { 'application/json': { schema: healthSchema } },
    },
  },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/ready',
  summary: 'Database readiness',
  responses: {
    200: { description: 'Database connected' },
    503: { description: 'Database unavailable' },
  },
});
registry.registerComponent('securitySchemes', 'DemoApiKey', {
  type: 'apiKey',
  in: 'header',
  name: 'X-API-Key',
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/demo-emails',
  summary: 'Send a local Mailpit demo email (disabled by default)',
  security: [{ DemoApiKey: [] }],
  request: {
    headers: z.object({ 'Idempotency-Key': z.string().min(8).max(128) }),
    body: {
      content: { 'application/json': { schema: demoEmailRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'SMTP accepted demo email',
      content: { 'application/json': { schema: demoEmailResponseSchema } },
    },
    200: {
      description: 'Existing request; never resends automatically',
      content: { 'application/json': { schema: demoEmailResponseSchema } },
    },
    400: { description: 'Invalid input' },
    401: { description: 'Missing or invalid demo key' },
    404: { description: 'Demo disabled' },
    409: { description: 'Idempotency key conflicts' },
    502: {
      description:
        'SMTP send failed; response includes job status and safe error',
    },
  },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/demo-emails/{id}',
  summary: 'Read status of a demo email job',
  security: [{ DemoApiKey: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Job status without personal data',
      content: { 'application/json': { schema: demoEmailResponseSchema } },
    },
    400: { description: 'Invalid UUID' },
    401: { description: 'Unauthorized' },
    404: { description: 'Not found or demo disabled' },
  },
});
export const openapi = new OpenApiGeneratorV31(
  registry.definitions,
).generateDocument({
  openapi: '3.1.0',
  info: { title: 'SkyCinema notification', version: '0.1.0' },
});
