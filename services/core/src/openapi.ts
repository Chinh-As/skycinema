import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  bookingCombosResponseSchema,
  bookingDetailResponseSchema,
  createBookingRequestSchema,
  createSeatHoldRequestSchema,
  createSeatHoldResponseSchema,
  errorSchema,
  healthSchema,
  lookupBookingRequestSchema,
  lookupBookingResponseSchema,
  paymentCallbackAckSchema,
  paymentCallbackPayloadSchema,
  paymentTransactionRequestSchema,
  paymentTransactionResponseSchema,
  paymentSimulationRequestSchema,
  releaseSeatHoldResponseSchema,
  seatHoldDetailResponseSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';
import { registerAssistantOpenApi } from './modules/assistant/assistant.openapi';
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
registerAssistantOpenApi(registry);

registry.registerPath({
  method: 'get',
  path: '/api/v1/showtimes/{showtimeId}/seats',
  summary: 'Đọc sơ đồ ghế và trạng thái chiếm giữ hiện hành của suất chiếu',
  security: [{ bearerAuth: [] }, { guestSessionCookie: [] }, {}],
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
  security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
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
      description:
        'Xung đột giữ trùng ghế (SEAT_CONFLICT), ghế bảo trì/không khả dụng (SEAT_UNAVAILABLE) hoặc suất chiếu đã ngừng bán online (ONLINE_SALES_CLOSED)',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/holds/{holdId}',
  summary: 'Giải phóng phiên giữ ghế thuộc chủ sở hữu hiện tại',
  security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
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

registry.registerPath({
  method: 'get',
  path: '/api/v1/holds/{holdId}',
  summary: 'Đọc chi tiết phiên giữ ghế còn hiệu lực của chủ sở hữu',
  security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
  request: {
    params: z.object({ holdId: z.string().uuid() }),
  },
  responses: {
    200: {
      description: 'Thông tin suất chiếu và ghế đang giữ',
      content: {
        'application/json': { schema: seatHoldDetailResponseSchema },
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
      description: 'Phiên giữ đã hết hạn hoặc đã chuyển thành đơn đặt chỗ',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings/combos',
  summary: 'Lấy danh mục combo bắp nước đang mở bán kèm đơn giá VND từ server',
  security: [],
  responses: {
    200: {
      description: 'Danh mục combo đang mở bán',
      content: {
        'application/json': { schema: bookingCombosResponseSchema },
      },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings',
  summary:
    'Tạo đơn đặt chỗ từ phiên giữ ghế cho Guest/Customer với tổng tiền tính tại server',
  security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
  request: {
    body: {
      content: {
        'application/json': { schema: createBookingRequestSchema },
      },
    },
  },
  responses: {
    201: {
      description: 'Tạo đơn đặt chỗ thành công ở trạng thái pending_payment',
      content: {
        'application/json': { schema: bookingDetailResponseSchema },
      },
    },
    400: {
      description: 'Dữ liệu đầu vào hoặc combo không hợp lệ',
      content: { 'application/json': { schema: errorSchema } },
    },
    401: {
      description: 'Thiếu phiên khách hàng hoặc token đăng nhập',
      content: { 'application/json': { schema: errorSchema } },
    },
    403: {
      description: 'Không có quyền sử dụng phiên giữ ghế',
      content: { 'application/json': { schema: errorSchema } },
    },
    409: {
      description: 'Phiên giữ đã hết hạn, đã chuyển đơn hoặc hết giờ mở bán',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings/lookup',
  summary:
    'Tra cứu đơn đặt chỗ bằng mã đặt chỗ và email (có rate limit & cấp cookie tra cứu)',
  security: [],
  request: {
    body: {
      content: {
        'application/json': { schema: lookupBookingRequestSchema },
      },
    },
  },
  responses: {
    200: {
      description:
        'Tóm tắt đơn đặt chỗ (hỗ trợ cả 4 trạng thái: pending_payment, confirmed, cancelled, expired) đã che thông tin cá nhân',
      content: {
        'application/json': { schema: lookupBookingResponseSchema },
      },
    },
    404: {
      description: 'Không tìm thấy đơn khớp mã và email',
      content: { 'application/json': { schema: errorSchema } },
    },
    429: {
      description: 'Vượt ngưỡng tần suất tra cứu',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings/{bookingId}',
  summary:
    'Đọc chi tiết đơn đặt chỗ theo mã UUID hoặc bookingCode với phân quyền & mức che PII phù hợp',
  security: [
    { bearerAuth: [] },
    { guestSessionCookie: [] },
    { lookupSessionCookie: [] },
  ],
  request: {
    params: z.object({ bookingId: z.string().min(1) }),
  },
  responses: {
    200: {
      description: 'Chi tiết đơn đặt chỗ (full hoặc masked theo quyền)',
      content: {
        'application/json': { schema: bookingDetailResponseSchema },
      },
    },
    401: {
      description: 'Chưa xác thực phiên chủ đơn hoặc tra cứu',
      content: { 'application/json': { schema: errorSchema } },
    },
    403: {
      description: 'Không có quyền hoặc ngoài phạm vi cụm rạp',
      content: { 'application/json': { schema: errorSchema } },
    },
    404: {
      description: 'Không tìm thấy đơn đặt chỗ',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings/{bookingId}/payments',
  summary:
    'Core proxy khởi tạo giao dịch thanh toán sang Payment Service (kiểm tra chủ đơn)',
  security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
  request: {
    params: z.object({ bookingId: z.string().min(1) }),
  },
  responses: {
    200: {
      description: 'Trả lại giao dịch pending đang hiệu lực (lũy đẳng)',
      content: {
        'application/json': { schema: paymentTransactionResponseSchema },
      },
    },
    201: {
      description: 'Khởi tạo giao dịch thanh toán mới thành công',
      content: {
        'application/json': { schema: paymentTransactionResponseSchema },
      },
    },
    401: {
      description: 'Chưa xác thực chủ đơn',
      content: { 'application/json': { schema: errorSchema } },
    },
    403: {
      description: 'Không phải chủ sở hữu đơn đặt chỗ',
      content: { 'application/json': { schema: errorSchema } },
    },
    404: {
      description: 'Không tìm thấy đơn đặt chỗ',
      content: { 'application/json': { schema: errorSchema } },
    },
    409: {
      description: 'Đơn đã hết hạn hoặc không ở trạng thái chờ thanh toán',
      content: { 'application/json': { schema: errorSchema } },
    },
    502: {
      description: 'Dịch vụ thanh toán lỗi hoặc quá thời gian chờ',
      content: { 'application/json': { schema: errorSchema } },
    },
    503: {
      description: 'Chưa cấu hình kết nối dịch vụ thanh toán',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings/{bookingId}/payments/{paymentTransactionId}',
  summary: 'Core proxy đọc trạng thái giao dịch thanh toán thuộc đơn đặt chỗ',
  security: [
    { bearerAuth: [] },
    { guestSessionCookie: [] },
    { lookupSessionCookie: [] },
  ],
  request: {
    params: z.object({
      bookingId: z.string().min(1),
      paymentTransactionId: z.string().min(1),
    }),
  },
  responses: {
    200: {
      description: 'Trạng thái giao dịch hiện hành từ dịch vụ Payment',
      content: {
        'application/json': { schema: paymentTransactionResponseSchema },
      },
    },
    401: {
      description: 'Chưa xác thực',
      content: { 'application/json': { schema: errorSchema } },
    },
    403: {
      description: 'Không có quyền hoặc ngoài phạm vi cụm rạp',
      content: { 'application/json': { schema: errorSchema } },
    },
    404: {
      description: 'Không tìm thấy đơn hoặc giao dịch không thuộc đơn',
      content: { 'application/json': { schema: errorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/internal/bookings/payment-callback',
  summary:
    'Nhận callback kết quả thanh toán (succeeded, failed, expired) từ Payment Service (xác minh HMAC-SHA256, chống trùng, phát hành vé)',
  security: [{ paymentHmac: [] }],
  request: {
    headers: z.object({
      'X-Payment-Timestamp': z.string(),
      'X-Payment-Signature': z.string(),
    }),
    body: {
      content: {
        'application/json': { schema: paymentCallbackPayloadSchema },
      },
    },
  },
  responses: {
    200: {
      description: 'ACK kết quả xử lý callback (lũy đẳng)',
      content: {
        'application/json': { schema: paymentCallbackAckSchema },
      },
    },
    400: {
      description: 'Payload callback không hợp lệ',
      content: { 'application/json': { schema: errorSchema } },
    },
    401: {
      description: 'Chữ ký HMAC hoặc dấu thời gian không hợp lệ',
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
