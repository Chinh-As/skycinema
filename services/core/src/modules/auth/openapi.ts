import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  adminCreateUserRequestSchema,
  adminUpdateUserRequestSchema,
  adminUpdateUserStatusRequestSchema,
  adminUserResponseSchema,
  adminUsersListResponseSchema,
  adminUsersQuerySchema,
  authMeResponseSchema,
  authProvidersResponseSchema,
  authSessionResponseSchema,
  changePasswordRequestSchema,
  errorSchema,
  forgotPasswordRequestSchema,
  googleLinkUrlResponseSchema,
  loginRequestSchema,
  messageResponseSchema,
  oauthAccountsResponseSchema,
  oauthProviderParamSchema,
  registerRequestSchema,
  registerResponseSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  updateProfileRequestSchema,
  uuidParamSchema,
  verifyEmailRequestSchema,
} from '@skycinema/contracts';

const errorJsonContent = {
  'application/json': { schema: errorSchema },
};

const messageJsonContent = {
  'application/json': { schema: messageResponseSchema },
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

  const refreshCookie = registry.registerComponent(
    'securitySchemes',
    'refreshCookie',
    {
      type: 'apiKey',
      in: 'cookie',
      name: 'sky_refresh_token',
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
        description: 'Tạo tài khoản chờ xác thực email',
        content: { 'application/json': { schema: registerResponseSchema } },
      },
      400: {
        description: 'Dữ liệu đầu vào không hợp lệ',
        content: errorJsonContent,
      },
      409: { description: 'Email đã được đăng ký', content: errorJsonContent },
      429: { description: 'Quá nhiều yêu cầu', content: errorJsonContent },
      502: {
        description: 'Gửi email xác thực thất bại',
        content: errorJsonContent,
      },
      503: {
        description: 'Dịch vụ gửi email chưa sẵn sàng',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/verify-email',
    tags: ['Auth'],
    summary: 'Xác thực email kích hoạt tài khoản',
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: verifyEmailRequestSchema } },
      },
    },
    responses: {
      200: {
        description: 'Xác thực email thành công',
        content: messageJsonContent,
      },
      400: {
        description: 'Token không hợp lệ hoặc đã hết hạn',
        content: errorJsonContent,
      },
      403: { description: 'Tài khoản đã bị khóa', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/resend-verification',
    tags: ['Auth'],
    summary: 'Gửi lại email xác thực tài khoản',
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
        description: 'Phản hồi gửi lại email xác thực',
        content: messageJsonContent,
      },
      400: {
        description: 'Dữ liệu đầu vào không hợp lệ',
        content: errorJsonContent,
      },
      429: { description: 'Quá nhiều yêu cầu', content: errorJsonContent },
      502: {
        description: 'Gửi lại email xác thực thất bại',
        content: errorJsonContent,
      },
      503: {
        description: 'Dịch vụ gửi email chưa sẵn sàng',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/login',
    tags: ['Auth'],
    summary: 'Đăng nhập, cấp Access Token JWT và cookie Refresh Token',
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
      429: { description: 'Quá nhiều yêu cầu', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/refresh',
    tags: ['Auth'],
    summary: 'Xoay vòng Refresh Token cookie và cấp Access Token mới',
    security: [{ [refreshCookie.name]: [] }],
    responses: {
      200: {
        description: 'Làm mới phiên thành công',
        content: { 'application/json': { schema: authSessionResponseSchema } },
      },
      401: {
        description: 'Cookie không hợp lệ hoặc phiên đã bị thu hồi',
        content: errorJsonContent,
      },
      403: {
        description: 'Origin không được phép hoặc tài khoản đã bị khóa',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout',
    tags: ['Auth'],
    summary: 'Đăng xuất và thu hồi Refresh Token hiện tại',
    security: [{ [refreshCookie.name]: [] }],
    responses: {
      200: { description: 'Đăng xuất thành công', content: messageJsonContent },
      403: { description: 'Origin không được phép', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/forgot-password',
    tags: ['Auth'],
    summary: 'Yêu cầu đặt lại mật khẩu qua email',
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
        description: 'Phản hồi chung không lộ trạng thái tài khoản',
        content: messageJsonContent,
      },
      400: {
        description: 'Dữ liệu đầu vào không hợp lệ',
        content: errorJsonContent,
      },
      429: { description: 'Quá nhiều yêu cầu', content: errorJsonContent },
      502: {
        description: 'Gửi email đặt lại mật khẩu thất bại',
        content: errorJsonContent,
      },
      503: {
        description: 'Dịch vụ gửi email chưa sẵn sàng',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/reset-password',
    tags: ['Auth'],
    summary: 'Đặt lại mật khẩu mới bằng token và thu hồi các phiên cũ',
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: resetPasswordRequestSchema } },
      },
    },
    responses: {
      200: {
        description: 'Đặt lại mật khẩu thành công',
        content: messageJsonContent,
      },
      400: {
        description: 'Token hoặc mật khẩu mới không hợp lệ',
        content: errorJsonContent,
      },
      403: { description: 'Tài khoản đã bị khóa', content: errorJsonContent },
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
      403: { description: 'Tài khoản đã bị khóa', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/users/me',
    tags: ['Users'],
    summary: 'Xem hồ sơ người dùng hiện tại',
    security: [{ [bearerAuth.name]: [] }],
    responses: {
      200: {
        description: 'Thông tin hồ sơ người dùng',
        content: { 'application/json': { schema: authMeResponseSchema } },
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: { description: 'Tài khoản đã bị khóa', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/users/me',
    tags: ['Users'],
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
        content: { 'application/json': { schema: authMeResponseSchema } },
      },
      400: {
        description: 'Dữ liệu đầu vào không hợp lệ',
        content: errorJsonContent,
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: { description: 'Tài khoản đã bị khóa', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/users/me/change-password',
    tags: ['Users'],
    summary: 'Đổi mật khẩu và thu hồi các phiên hiện có',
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
        content: messageJsonContent,
      },
      400: {
        description: 'Mật khẩu hiện tại sai hoặc dữ liệu không hợp lệ',
        content: errorJsonContent,
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: { description: 'Tài khoản đã bị khóa', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/providers',
    tags: ['Auth'],
    summary: 'Kiểm tra các phương thức đăng nhập OAuth được cấu hình',
    responses: {
      200: {
        description: 'Trạng thái bật/tắt nhà cung cấp OAuth',
        content: {
          'application/json': { schema: authProvidersResponseSchema },
        },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/google',
    tags: ['Auth'],
    summary: 'Khởi tạo luồng đăng nhập Google OAuth 2.0 (PKCE + state)',
    responses: {
      302: { description: 'Chuyển hướng tới trang xác thực Google' },
      503: {
        description: 'Google OAuth chưa được cấu hình',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/google/link-url',
    tags: ['Auth'],
    summary: 'Sinh liên kết liên kết tài khoản Google cho người dùng hiện tại',
    security: [{ [bearerAuth.name]: [] }],
    responses: {
      200: {
        description: 'URL xác thực Google OAuth',
        content: {
          'application/json': { schema: googleLinkUrlResponseSchema },
        },
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      503: {
        description: 'Google OAuth chưa được cấu hình',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/google/callback',
    tags: ['Auth'],
    summary:
      'Callback Google OAuth: đăng nhập tài khoản đã liên kết hoặc tạo user mới (không tự liên kết theo email)',
    responses: {
      302: { description: 'Chuyển hướng về ứng dụng frontend' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/users/me/oauth-accounts',
    tags: ['Users'],
    summary: 'Xem danh sách tài khoản OAuth đã liên kết',
    security: [{ [bearerAuth.name]: [] }],
    responses: {
      200: {
        description: 'Danh sách liên kết OAuth',
        content: {
          'application/json': { schema: oauthAccountsResponseSchema },
        },
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: { description: 'Tài khoản đã bị khóa', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/users/me/oauth-accounts/{provider}',
    tags: ['Users'],
    summary: 'Hủy liên kết tài khoản OAuth (chặn nếu chưa có mật khẩu)',
    security: [{ [bearerAuth.name]: [] }],
    request: { params: oauthProviderParamSchema },
    responses: {
      200: {
        description: 'Đã hủy liên kết tài khoản',
        content: messageJsonContent,
      },
      400: {
        description: 'Không thể hủy phương thức đăng nhập duy nhất',
        content: errorJsonContent,
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      404: {
        description: 'Chưa liên kết tài khoản',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/users',
    tags: ['Admin Users'],
    summary: 'Danh sách người dùng (Admin toàn hệ thống, Manager theo cụm rạp)',
    security: [{ [bearerAuth.name]: [] }],
    request: { query: adminUsersQuerySchema },
    responses: {
      200: {
        description: 'Danh sách người dùng có phân trang',
        content: {
          'application/json': { schema: adminUsersListResponseSchema },
        },
      },
      400: {
        description: 'Tham số truy vấn không hợp lệ',
        content: errorJsonContent,
      },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: {
        description: 'Không đủ quyền truy cập',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/users',
    tags: ['Admin Users'],
    summary: 'Tạo tài khoản nhân sự/người dùng nội bộ',
    security: [{ [bearerAuth.name]: [] }],
    request: {
      body: {
        required: true,
        content: {
          'application/json': { schema: adminCreateUserRequestSchema },
        },
      },
    },
    responses: {
      201: {
        description: 'Tạo tài khoản thành công',
        content: { 'application/json': { schema: adminUserResponseSchema } },
      },
      400: { description: 'Dữ liệu không hợp lệ', content: errorJsonContent },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: { description: 'Không đủ quyền', content: errorJsonContent },
      409: { description: 'Email đã tồn tại', content: errorJsonContent },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/admin/users/{id}',
    tags: ['Admin Users'],
    summary: 'Cập nhật thông tin, vai trò hoặc cụm rạp được gán',
    security: [{ [bearerAuth.name]: [] }],
    request: {
      params: uuidParamSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: adminUpdateUserRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Cập nhật thành công',
        content: { 'application/json': { schema: adminUserResponseSchema } },
      },
      400: { description: 'Dữ liệu không hợp lệ', content: errorJsonContent },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: { description: 'Không đủ quyền', content: errorJsonContent },
      404: {
        description: 'Không tìm thấy người dùng',
        content: errorJsonContent,
      },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/admin/users/{id}/status',
    tags: ['Admin Users'],
    summary: 'Khóa hoặc mở khóa tài khoản người dùng',
    security: [{ [bearerAuth.name]: [] }],
    request: {
      params: uuidParamSchema,
      body: {
        required: true,
        content: {
          'application/json': { schema: adminUpdateUserStatusRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Cập nhật trạng thái thành công',
        content: { 'application/json': { schema: adminUserResponseSchema } },
      },
      400: { description: 'Dữ liệu không hợp lệ', content: errorJsonContent },
      401: { description: 'Chưa đăng nhập', content: errorJsonContent },
      403: { description: 'Không đủ quyền', content: errorJsonContent },
      404: {
        description: 'Không tìm thấy người dùng',
        content: errorJsonContent,
      },
    },
  });
}
