import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  createSeatHoldRequestSchema,
  createSeatHoldResponseSchema,
  errorSchema,
  healthSchema,
  paymentCallbackAckSchema,
  paymentCallbackPayloadSchema,
  paymentTransactionRequestSchema,
  paymentTransactionResponseSchema,
  releaseSeatHoldResponseSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';
import { registerAuthOpenApi } from './modules/auth/openapi';
import { registerCinemasOpenApi } from './modules/cinemas/cinemas.openapi';
import { registerMoviesOpenApi } from './modules/movies/movies.openapi';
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

registry.registerPath({
  method: 'get',
  path: '/api/v1/showtimes/{showtimeId}/seats',
  summary: 'Đọc sơ đồ ghế và trạng thái chiếm giữ hiện hành của suất chiếu',
  request: {
    params: z.object({ showtimeId: z.string().min(1) }),
  },
  responses: {
    200: {
      description:
        'Danh sách ghế kèm trạng thái hiện hành và phiên giữ (nếu có)',
      content: {
        'application/json': { schema: showtimeSeatsResponseSchema },
      },
    },
    404: {
      description: 'Không tìm thấy suất chiếu',
      content: { 'application/json': { schema: errorSchema } },
    },
    503: {
      description: 'Nguồn sơ đồ phân hệ Rạp tạm gián đoạn',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/showtimes/{showtimeId}/holds',
  summary:
    'Tạo hoặc thay thế nguyên tử phiên giữ ghế với thời hạn do server quyết định',
  request: {
    params: z.object({ showtimeId: z.string().min(1) }),
    body: {
      content: {
        'application/json': { schema: createSeatHoldRequestSchema },
      },
    },
  },
  responses: {
    201: {
      description: 'Giữ ghế thành công',
      content: {
        'application/json': { schema: createSeatHoldResponseSchema },
      },
    },
    400: {
      description: 'Dữ liệu chọn ghế không hợp lệ / quá 8 chỗ / lẻ ghế đôi',
      content: { 'application/json': { schema: errorSchema } },
    },
    404: {
      description: 'Không tìm thấy suất chiếu',
      content: { 'application/json': { schema: errorSchema } },
    },
    409: {
      description: 'Xung đột giữ trùng ghế hoặc suất chiếu đã ngừng bán online',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/holds/{holdId}',
  summary: 'Giải phóng phiên giữ ghế thuộc chủ sở hữu hiện tại',
  request: {
    params: z.object({ holdId: z.string().uuid() }),
  },
  responses: {
    200: {
      description:
        'Đã giải phóng (hoặc xác nhận lũy đẳng nếu đã released/expired)',
      content: {
        'application/json': { schema: releaseSeatHoldResponseSchema },
      },
    },
    403: {
      description: 'Không phải chủ sở hữu phiên giữ ghế',
      content: { 'application/json': { schema: errorSchema } },
    },
    404: {
      description: 'Không tìm thấy phiên giữ ghế',
      content: { 'application/json': { schema: errorSchema } },
    },
    409: {
      description: 'Phiên giữ đã chuyển thành đơn đặt chỗ',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});
export const openapi = new OpenApiGeneratorV31(
  registry.definitions,
).generateDocument({
  openapi: '3.1.0',
  info: { title: 'SkyCinema core', version: '0.1.0' },
});
