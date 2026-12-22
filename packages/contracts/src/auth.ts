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

export const resetPasswordFormSchema = resetPasswordRequestSchema
  .extend({
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });
export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;

export const updateProfileRequestSchema = z.object({
  fullName: fullNameSchema,
  phone: phoneSchema.nullable().optional(),
});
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
  lockedReason: z
    .string()
    .trim()
    .max(255, 'Lý do khóa tối đa 255 ký tự')
    .nullable()
    .optional(),
});
export type AdminUpdateUserStatusRequest = z.infer<
  typeof adminUpdateUserStatusRequestSchema
>;

export const adminUsersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  role: userRoleSchema.optional(),
  status: userStatusSchema.optional(),
  cinemaId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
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

export const adminUserResponseSchema = z.object({
  data: authUserSchema,
});
export type AdminUserResponse = z.infer<typeof adminUserResponseSchema>;

export const uuidParamSchema = z.object({
  id: z.string().uuid('Mã định danh không hợp lệ'),
});

export const OAUTH_PROVIDERS = ['google'] as const;
export const oauthProviderSchema = z.enum(OAUTH_PROVIDERS);
export type OAuthProvider = z.infer<typeof oauthProviderSchema>;

export const oauthProviderParamSchema = z.object({
  provider: oauthProviderSchema,
});

export const oauthAccountSchema = z.object({
  id: z.string().uuid(),
  provider: oauthProviderSchema,
  providerEmail: z.string().email(),
  linkedAt: z.string().datetime(),
});
export type OAuthAccount = z.infer<typeof oauthAccountSchema>;

export const oauthAccountsResponseSchema = z.object({
  data: z.object({
    accounts: z.array(oauthAccountSchema),
    hasPassword: z.boolean(),
    googleEnabled: z.boolean(),
  }),
});
export type OAuthAccountsResponse = z.infer<typeof oauthAccountsResponseSchema>;

export const authProvidersResponseSchema = z.object({
  data: z.object({
    google: z.boolean(),
  }),
});
export type AuthProvidersResponse = z.infer<typeof authProvidersResponseSchema>;

export const googleLinkUrlResponseSchema = z.object({
  data: z.object({
    url: z.string().url(),
  }),
});
export type GoogleLinkUrlResponse = z.infer<typeof googleLinkUrlResponseSchema>;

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
