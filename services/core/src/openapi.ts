import { completeOpenApi } from '@skycinema/service-kit';
import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  errorSchema,
  healthSchema,
  paymentCallbackAckSchema,
  paymentCallbackPayloadSchema,
  paymentTransactionRequestSchema,
  paymentTransactionResponseSchema,
  paymentSimulationRequestSchema,
  refundCallbackAckSchema,
  refundCallbackPayloadSchema,
} from '@skycinema/contracts';
import { registerAssistantOpenApi } from './modules/assistant/assistant.openapi';
import { registerAuthOpenApi } from './modules/auth/openapi';
import { registerBookingsOpenApi } from './modules/bookings/bookings.openapi';
import { registerCinemasOpenApi } from './modules/cinemas/cinemas.openapi';
import { registerMoviesOpenApi } from './modules/movies/movies.openapi';
import { registerShareOpenApi } from './modules/share/share.openapi';
import { registerReportsOpenApi } from './modules/reports/reports.openapi';

extendZodWithOpenApi(z);
const registry = new OpenAPIRegistry();

function toOpenApiSchemaComponent(schema: z.ZodType) {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

registry.registerComponent(
  'schemas',
  'ErrorResponse',
  toOpenApiSchemaComponent(errorSchema),
);
registry.registerComponent(
  'schemas',
  'PaymentTransactionRequest',
  toOpenApiSchemaComponent(paymentTransactionRequestSchema),
);
registry.registerComponent(
  'schemas',
  'PaymentTransactionResponse',
  toOpenApiSchemaComponent(paymentTransactionResponseSchema),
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
registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
  description: 'JWT Access Token của thành viên/nhân sự',
});
registry.registerComponent('securitySchemes', 'guestSessionCookie', {
  type: 'apiKey',
  in: 'cookie',
  name: 'sky_guest_session',
  description: 'Cookie phiên khách vãng lai (HttpOnly, SameSite=Strict)',
});
registry.registerComponent('securitySchemes', 'lookupSessionCookie', {
  type: 'apiKey',
  in: 'cookie',
  name: 'sky_booking_lookup',
  description: 'Cookie phiên tra cứu ký HMAC-SHA256 (TTL 30 phút)',
});
registry.registerComponent('securitySchemes', 'paymentHmac', {
  type: 'apiKey',
  in: 'header',
  name: 'X-Payment-Signature',
  description:
    'Chữ ký HMAC-SHA256 trên rawBody kèm header X-Payment-Timestamp (±300s)',
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings/{bookingId}/payments/{paymentTransactionId}/simulate',
  summary: 'Chủ đơn mô phỏng thanh toán khi bật chế độ thử nghiệm',
  security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
  request: {
    params: z.object({
      bookingId: z.string(),
      paymentTransactionId: z.string(),
    }),
    body: {
      required: true,
      content: {
        'application/json': { schema: paymentSimulationRequestSchema },
      },
    },
  },
  responses: {
    202: { description: 'Chờ callback xác nhận đơn' },
    400: { description: 'Sai dữ liệu' },
    401: { description: 'Thiếu phiên' },
    403: { description: 'Không phải chủ đơn' },
    404: { description: 'Đã tắt hoặc sai giao dịch' },
    409: { description: 'Đơn không còn hiệu lực' },
    502: { description: 'Lỗi Payment' },
    503: { description: 'Thiếu cấu hình' },
  },
});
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

registerAuthOpenApi(registry);
registerCinemasOpenApi(registry);
registerMoviesOpenApi(registry);
registerShareOpenApi(registry);
registerAssistantOpenApi(registry);
registerReportsOpenApi(registry);
registerBookingsOpenApi(registry);

export const openapi = completeOpenApi(
  new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: { title: 'SkyCinema core', version: '0.1.0' },
  }),
);
