import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  acceptedResponseSchema,
  authMeResponseSchema,
  authSessionResponseSchema,
  changePasswordRequestSchema,
  changePasswordResponseSchema,
  errorSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  logoutAllResponseSchema,
  logoutResponseSchema,
  refreshResponseSchema,
  registerRequestSchema,
  registerResponseSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  resetPasswordResponseSchema,
  updateProfileRequestSchema,
  updateProfileResponseSchema,
  verifyEmailRequestSchema,
  verifyEmailResponseSchema,
} from '@skycinema/contracts';

const errorJsonContent = {
  'application/json': { schema: errorSchema },
};

export function registerAuthOpenApi(registry: OpenAPIRegistry): void {
  const bearerAuth = registry.registerComponent(
    'securitySchemes',
    'bearerAuth',
    {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    },
  );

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

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/refresh',
    tags: ['Auth'],
    summary: 'Xoay vòng refresh cookie và cấp access token mới',
    responses: {
      200: {
        description: 'Phiên đăng nhập mới',
        content: { 'application/json': { schema: refreshResponseSchema } },
      },
      401: {
        description: 'Refresh token không hợp lệ hoặc bị dùng lại',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout',
    tags: ['Auth'],
    summary: 'Đăng xuất phiên hiện tại',
    responses: {
      200: {
        description: 'Đã đăng xuất',
        content: { 'application/json': { schema: logoutResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout-all',
    tags: ['Auth'],
    summary: 'Đăng xuất trên mọi thiết bị',
    security: [{ [bearerAuth.name]: [] }],
    responses: {
      200: {
        description: 'Đã thu hồi toàn bộ phiên',
        content: { 'application/json': { schema: logoutAllResponseSchema } },
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/verify-email',
    tags: ['Auth'],
    summary: 'Xác thực email từ token',
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: verifyEmailRequestSchema } },
      },
    },
    responses: {
      200: {
        description: 'Email đã được xác thực',
        content: { 'application/json': { schema: verifyEmailResponseSchema } },
      },
      400: {
        description: 'Token không hợp lệ hoặc hết hạn',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/resend-verification',
    tags: ['Auth'],
    summary: 'Gửi lại email xác thực (anti-enumeration)',
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: resendVerificationRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Đã tiếp nhận yêu cầu',
        content: { 'application/json': { schema: acceptedResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/forgot-password',
    tags: ['Auth'],
    summary: 'Yêu cầu đặt lại mật khẩu (anti-enumeration)',
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: forgotPasswordRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Đã tiếp nhận yêu cầu',
        content: { 'application/json': { schema: acceptedResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/reset-password',
    tags: ['Auth'],
    summary: 'Đặt lại mật khẩu từ token',
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: resetPasswordRequestSchema } },
      },
    },
    responses: {
      200: {
        description: 'Đặt lại mật khẩu thành công',
        content: {
          'application/json': { schema: resetPasswordResponseSchema },
        },
      },
      400: {
        description: 'Token không hợp lệ hoặc hết hạn',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/auth/profile',
    tags: ['Auth'],
    summary: 'Cập nhật hồ sơ cá nhân',
    security: [{ [bearerAuth.name]: [] }],
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: updateProfileRequestSchema } },
      },
    },
    responses: {
      200: {
        description: 'Hồ sơ đã cập nhật',
        content: {
          'application/json': { schema: updateProfileResponseSchema },
        },
      },
      400: { description: 'Dữ liệu không hợp lệ', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/change-password',
    tags: ['Auth'],
    summary: 'Đổi mật khẩu (thu hồi các phiên khác)',
    security: [{ [bearerAuth.name]: [] }],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: changePasswordRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Đổi mật khẩu thành công',
        content: {
          'application/json': { schema: changePasswordResponseSchema },
        },
      },
      400: {
        description: 'Mật khẩu hiện tại không đúng',
        content: errorJsonContent,
      },
    },
  });
}
