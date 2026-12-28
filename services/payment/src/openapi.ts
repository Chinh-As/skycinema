import { completeOpenApi } from '@skycinema/service-kit';
import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  healthSchema,
  paymentCallbackHeadersSchema,
  paymentCompletionResponseSchema,
  paymentCallbackEventResponseSchema,
  paymentSimulationRequestSchema,
  paymentCallbackPayloadSchema,
  paymentCallbackAckSchema,
  paymentRefundRequestSchema,
  paymentRefundResponseSchema,
  paymentTransactionRequestSchema,
  paymentTransactionResponseSchema,
  refundCallbackAckSchema,
  refundCallbackPayloadSchema,
  refundIdempotencyKeySchema,
} from '@skycinema/contracts';
extendZodWithOpenApi(z);
const registry = new OpenAPIRegistry();
function toOpenApiSchemaComponent(schema: z.ZodType) {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}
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
registry.registerComponent('securitySchemes', 'CoreServiceSecret', {
  type: 'apiKey',
  in: 'header',
  name: 'X-Service-Secret',
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/payments/transactions',
  summary: 'Core creates a payment transaction using the configured gateway',
  security: [{ CoreServiceSecret: [] }],
  request: {
    body: {
      content: {
        'application/json': { schema: paymentTransactionRequestSchema },
      },
    },
  },
  responses: {
    201: {
      description: 'New pending transaction',
      content: {
        'application/json': { schema: paymentTransactionResponseSchema },
      },
    },
    200: {
      description: 'Existing idempotent transaction',
      content: {
        'application/json': { schema: paymentTransactionResponseSchema },
      },
    },
    400: { description: 'Invalid request, amount or expiry' },
    401: { description: 'Invalid service token' },
    409: { description: 'Key reused with different data' },
    503: { description: 'Service auth not configured' },
  },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/payments/transactions/{id}',
  summary: 'Internal transaction lookup — not a public browser API',
  security: [{ CoreServiceSecret: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description:
        'Transaction state. An overdue pending payment expires atomically with its payment.expired event.',
      content: {
        'application/json': { schema: paymentTransactionResponseSchema },
      },
    },
    400: { description: 'Invalid ID' },
    401: { description: 'Invalid service token' },
    404: { description: 'Not found' },
    503: { description: 'Service auth not configured' },
  },
});
registry.registerComponent(
  'schemas',
  'PaymentCallbackHeaders',
  toOpenApiSchemaComponent(paymentCallbackHeadersSchema),
);
registry.registerComponent(
  'schemas',
  'PaymentCallbackPayload',
  toOpenApiSchemaComponent(paymentCallbackPayloadSchema),
);
registry.registerComponent(
  'schemas',
  'PaymentCallbackAck',
  toOpenApiSchemaComponent(paymentCallbackAckSchema),
);
registry.registerComponent(
  'schemas',
  'RefundCallbackPayload',
  toOpenApiSchemaComponent(refundCallbackPayloadSchema),
);
registry.registerComponent(
  'schemas',
  'RefundCallbackAck',
  toOpenApiSchemaComponent(refundCallbackAckSchema),
);
registry.registerPath({
  method: 'post',
  path: '/api/v1/payments/transactions/{id}/simulate',
  summary:
    'Internal local simulation: atomically record outcome and enqueue callback',
  description:
    'Disabled by default. Does not grant browser access, charge money or refund automatically.',
  security: [{ CoreServiceSecret: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      content: {
        'application/json': { schema: paymentSimulationRequestSchema },
      },
    },
  },
  responses: {
    201: {
      description: 'New immutable callback event queued',
      content: {
        'application/json': { schema: paymentCompletionResponseSchema },
      },
    },
    200: {
      description: 'Same recorded outcome/event',
      content: {
        'application/json': { schema: paymentCompletionResponseSchema },
      },
    },
    400: { description: 'Invalid input' },
    401: { description: 'Invalid service token' },
    404: { description: 'Simulation disabled or transaction absent' },
    409: { description: 'Expired/conflicting/missing historical event' },
  },
});
registry.registerPath({
  method: 'get',
  path: '/api/v1/payments/callback-events/{id}',
  summary:
    'Internal callback status and attempts, including manual refund flag',
  security: [{ CoreServiceSecret: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Delivery state without secret/raw body',
      content: {
        'application/json': { schema: paymentCallbackEventResponseSchema },
      },
    },
    400: { description: 'Invalid ID' },
    401: { description: 'Invalid service token' },
    404: { description: 'Event absent' },
  },
});
registry.registerPath({
  method: 'post',
  path: '/api/v1/payments/transactions/{id}/refund',
  summary: 'Idempotent refund for a succeeded payment transaction',
  security: [{ CoreServiceSecret: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    headers: z.object({
      'Idempotency-Key': refundIdempotencyKeySchema,
    }),
    body: {
      content: {
        'application/json': { schema: paymentRefundRequestSchema },
      },
    },
  },
  responses: {
    201: {
      description: 'Refund executed',
      content: {
        'application/json': { schema: paymentRefundResponseSchema },
      },
    },
    200: {
      description: 'Idempotent replay',
      content: {
        'application/json': { schema: paymentRefundResponseSchema },
      },
    },
    400: { description: 'Invalid input' },
    401: { description: 'Invalid service token' },
    404: { description: 'Payment not found' },
    409: { description: 'Idempotency conflict or not refundable' },
  },
});
export const openapi = completeOpenApi({
  ...new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: { title: 'SkyCinema payment', version: '0.1.0' },
  }),
  webhooks: Object.fromEntries(
    ['Payment', 'Refund'].map((kind) => [
      kind.toLowerCase() + 'Result',
      {
        post: {
          operationId: 'receive' + kind + 'Result',
          summary: kind + ' result delivered to Core',
          security: [],
          parameters: (
            ['X-Payment-Timestamp', 'X-Payment-Signature'] as const
          ).map((name) => ({
            name,
            in: 'header',
            required: true,
            schema: toOpenApiSchemaComponent(
              paymentCallbackHeadersSchema.shape[name],
            ),
          })),
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/' + kind + 'CallbackPayload',
                },
              },
            },
          },
          responses: {
            200: {
              description: 'Core acknowledgement',
              content: {
                'application/json': {
                  schema: {
                    $ref: '#/components/schemas/' + kind + 'CallbackAck',
                  },
                },
              },
            },
            401: { description: 'Invalid HMAC signature or timestamp' },
          },
        },
      },
    ]),
  ),
});
