import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  authMeResponseSchema,
  authSessionResponseSchema,
  errorSchema,
  healthSchema,
  loginRequestSchema,
  registerRequestSchema,
  registerResponseSchema,
} from '@skycinema/contracts';

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const errorJsonContent = {
  'application/json': { schema: errorSchema },
};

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

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/register',
  tags: ['Auth'],
  summary: 'Đăng ký tài khoản khách hàng',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: registerRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Đăng ký thành công',
      content: { 'application/json': { schema: registerResponseSchema } },
    },
    400: {
      description: 'Dữ liệu đầu vào không hợp lệ',
      content: errorJsonContent,
    },
    409: {
      description: 'Email đã được đăng ký',
      content: errorJsonContent,
    },
    429: {
      description: 'Quá nhiều yêu cầu',
      content: errorJsonContent,
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/login',
  tags: ['Auth'],
  summary: 'Đăng nhập và nhận access token JWT',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: loginRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Đăng nhập thành công',
      content: { 'application/json': { schema: authSessionResponseSchema } },
    },
    400: {
      description: 'Dữ liệu đầu vào không hợp lệ',
      content: errorJsonContent,
    },
    401: {
      description: 'Sai email hoặc mật khẩu',
      content: errorJsonContent,
    },
    403: {
      description: 'Tài khoản bị khóa hoặc chưa xác thực email',
      content: errorJsonContent,
    },
    429: {
      description: 'Quá nhiều yêu cầu',
      content: errorJsonContent,
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/auth/me',
  tags: ['Auth'],
  summary: 'Lấy thông tin tài khoản hiện tại từ JWT',
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    200: {
      description: 'Thông tin người dùng hiện tại',
      content: { 'application/json': { schema: authMeResponseSchema } },
    },
    401: {
      description: 'Thiếu hoặc token không hợp lệ',
      content: errorJsonContent,
    },
    403: {
      description: 'Tài khoản đã bị khóa',
      content: errorJsonContent,
    },
  },
});

export const openapi = new OpenApiGeneratorV31(
  registry.definitions,
).generateDocument({
  openapi: '3.1.0',
  info: { title: 'SkyCinema core', version: '0.1.0' },
});
