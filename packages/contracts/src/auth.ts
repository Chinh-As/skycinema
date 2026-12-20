import { z } from 'zod';

export const USER_ROLES = ['customer', 'staff', 'manager', 'admin'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

export const USER_STATUSES = [
  'pending_verification',
  'active',
  'locked',
] as const;
export const userStatusSchema = z.enum(USER_STATUSES);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const MAX_PASSWORD_BYTES = 72;

export function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập email')
  .max(255, 'Email tối đa 255 ký tự')
  .email('Email không đúng định dạng');

export const passwordSchema = z
  .string()
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .refine(
    (value) => getUtf8ByteLength(value) <= MAX_PASSWORD_BYTES,
    'Mật khẩu tối đa 72 byte (UTF-8)',
  )
  .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ cái viết hoa')
  .regex(/[a-z]/, 'Mật khẩu cần ít nhất 1 chữ cái viết thường')
  .regex(/[0-9]/, 'Mật khẩu cần ít nhất 1 chữ số');

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Họ và tên phải có ít nhất 2 ký tự')
  .max(120, 'Họ và tên tối đa 120 ký tự');

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^(0|\+84)[0-9]{8,10}$/, 'Số điện thoại Việt Nam không hợp lệ');

export const authUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string(),
  phone: z.string().nullable(),
  role: userRoleSchema,
  status: userStatusSchema,
  cinemaIds: z.array(z.string().uuid()),
  emailVerifiedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const registerRequestSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const registerFormSchema = registerRequestSchema
  .extend({
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });
export type RegisterFormValues = z.infer<typeof registerFormSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu')
    .refine(
      (value) => getUtf8ByteLength(value) <= MAX_PASSWORD_BYTES,
      'Mật khẩu tối đa 72 byte (UTF-8)',
    ),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const verifyEmailRequestSchema = z.object({
  token: z.string().trim().min(16, 'Mã xác thực không hợp lệ'),
});
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

export const resendVerificationRequestSchema = z.object({
  email: emailSchema,
});
export type ResendVerificationRequest = z.infer<
  typeof resendVerificationRequestSchema
>;

export const forgotPasswordRequestSchema = z.object({
  email: emailSchema,
});
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({
  token: z.string().trim().min(16, 'Mã đặt lại mật khẩu không hợp lệ'),
  newPassword: passwordSchema,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const updateProfileRequestSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
  })
  .refine(
    (value) => value.fullName !== undefined || value.phone !== undefined,
    'Vui lòng nhập ít nhất một thông tin cần cập nhật',
  );
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu hiện tại')
    .refine(
      (value) => getUtf8ByteLength(value) <= MAX_PASSWORD_BYTES,
      'Mật khẩu tối đa 72 byte (UTF-8)',
    ),
  newPassword: passwordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const adminCreateUserRequestSchema = z.object({
  email: emailSchema,
  fullName: fullNameSchema,
  phone: phoneSchema.nullable().optional(),
  password: passwordSchema,
  role: userRoleSchema,
  cinemaIds: z.array(z.string().uuid()).default([]),
});
export type AdminCreateUserRequest = z.infer<
  typeof adminCreateUserRequestSchema
>;

export const adminUpdateUserRequestSchema = z.object({
  fullName: fullNameSchema.optional(),
  phone: phoneSchema.nullable().optional(),
  role: userRoleSchema.optional(),
  cinemaIds: z.array(z.string().uuid()).optional(),
});
export type AdminUpdateUserRequest = z.infer<
  typeof adminUpdateUserRequestSchema
>;

export const adminUpdateUserStatusRequestSchema = z.object({
  status: z.enum(['active', 'locked']),
  reason: z
    .string()
    .trim()
    .max(255, 'Lý do khóa tối đa 255 ký tự')
    .nullable()
    .optional(),
});
export type AdminUpdateUserStatusRequest = z.infer<
  typeof adminUpdateUserStatusRequestSchema
>;

export const adminUsersQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    role: userRoleSchema.optional(),
    status: userStatusSchema.optional(),
    cinemaId: z.string().uuid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
  })
  // `pageSize` is the documented query name; `limit` stays as an alias.
  .transform((query) => {
    const size = query.pageSize ?? query.limit ?? 20;
    return { ...query, limit: size, pageSize: size };
  });
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

export const registerResponseSchema = z.object({
  data: authUserSchema,
});
export type RegisterResponse = z.infer<typeof registerResponseSchema>;

export const authSessionResponseSchema = z.object({
  data: z.object({
    accessToken: z.string(),
    expiresInSeconds: z.number().int().positive(),
    user: authUserSchema,
  }),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const authMeResponseSchema = z.object({
  data: authUserSchema,
});
export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;

export const messageResponseSchema = z.object({
  data: z.object({
    message: z.string(),
  }),
});
export type MessageResponse = z.infer<typeof messageResponseSchema>;

export const adminUsersListResponseSchema = z.object({
  data: z.array(authUserSchema),
  meta: z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
  }),
});
export type AdminUsersListResponse = z.infer<
  typeof adminUsersListResponseSchema
>;

/**
 * Ensures post-login redirects only target safe internal application paths.
 */
export function sanitizeReturnTo(value: string | null | undefined): string {
  if (!value) {
    return '/';
  }
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/';
  }
  if (trimmed.includes('\\') || /^\/[\s]/.test(trimmed)) {
    return '/';
  }
  return trimmed;
}

// --- Auth lifecycle responses (contracts/api-contracts.md §2) ---
export const refreshResponseSchema = authSessionResponseSchema;
export type RefreshResponse = AuthSessionResponse;

export const logoutResponseSchema = z.object({
  data: z.object({ loggedOut: z.literal(true) }),
});
export type LogoutResponse = z.infer<typeof logoutResponseSchema>;

export const logoutAllResponseSchema = z.object({
  data: z.object({ revokedSessions: z.number().int().nonnegative() }),
});
export type LogoutAllResponse = z.infer<typeof logoutAllResponseSchema>;

export const verifyEmailResponseSchema = z.object({
  data: z.object({ verified: z.literal(true) }),
});
export type VerifyEmailResponse = z.infer<typeof verifyEmailResponseSchema>;

/** Anti-enumeration acknowledgement for resend-verification / forgot-password. */
export const acceptedResponseSchema = z.object({
  data: z.object({ accepted: z.literal(true) }),
});
export type AcceptedResponse = z.infer<typeof acceptedResponseSchema>;
export const resendVerificationResponseSchema = acceptedResponseSchema;
export const forgotPasswordResponseSchema = acceptedResponseSchema;

export const resetPasswordResponseSchema = z.object({
  data: z.object({ reset: z.literal(true) }),
});
export type ResetPasswordResponse = z.infer<typeof resetPasswordResponseSchema>;

export const updateProfileResponseSchema = z.object({
  data: z.object({ user: authUserSchema }),
});
export type UpdateProfileResponse = z.infer<typeof updateProfileResponseSchema>;

export const changePasswordResponseSchema = z.object({
  data: z.object({ changed: z.literal(true) }),
});
export type ChangePasswordResponse = z.infer<
  typeof changePasswordResponseSchema
>;

// --- Admin user management (contracts §3.1) ---
export const adminUserRoleRequestSchema = z.object({
  role: userRoleSchema,
  cinemaIds: z.array(z.string().uuid()).default([]),
});
export type AdminUserRoleRequest = z.infer<typeof adminUserRoleRequestSchema>;
