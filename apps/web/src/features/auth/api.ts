import { z } from 'zod';
import {
  adminUserResponseSchema,
  adminUsersListResponseSchema,
  authMeResponseSchema,
  authProvidersResponseSchema,
  authSessionResponseSchema,
  googleLinkUrlResponseSchema,
  messageResponseSchema,
  oauthAccountsResponseSchema,
  registerResponseSchema,
  type AdminCreateUserRequest,
  type AdminUpdateUserRequest,
  type AdminUpdateUserStatusRequest,
  type AdminUserResponse,
  type AdminUsersListResponse,
  type AdminUsersQuery,
  type AuthMeResponse,
  type AuthProvidersResponse,
  type AuthSessionResponse,
  type ChangePasswordRequest,
  type ForgotPasswordRequest,
  type GoogleLinkUrlResponse,
  type LoginRequest,
  type MessageResponse,
  type OAuthAccountsResponse,
  type OAuthProvider,
  type RegisterRequest,
  type RegisterResponse,
  type ResendVerificationRequest,
  type ResetPasswordRequest,
  type UpdateProfileRequest,
  type VerifyEmailRequest,
} from '@skycinema/contracts';
import { apiRequest } from '../../lib/api';

export type AuthenticatedRequestFn = (
  path: string,
  options?: RequestInit,
) => Promise<unknown>;

export async function registerAccount(
  payload: RegisterRequest,
): Promise<RegisterResponse> {
  const data = await apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return registerResponseSchema.parse(data);
}

export async function verifyEmail(
  payload: VerifyEmailRequest,
): Promise<MessageResponse> {
  const data = await apiRequest('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return messageResponseSchema.parse(data);
}

export async function resendVerification(
  payload: ResendVerificationRequest,
): Promise<MessageResponse> {
  const data = await apiRequest('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return messageResponseSchema.parse(data);
}

export async function loginAccount(
  payload: LoginRequest,
): Promise<AuthSessionResponse> {
  const data = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return authSessionResponseSchema.parse(data);
}

export async function refreshSession(): Promise<AuthSessionResponse> {
  const data = await apiRequest('/auth/refresh', {
    method: 'POST',
  });
  return authSessionResponseSchema.parse(data);
}

export async function logoutSession(): Promise<MessageResponse> {
  const data = await apiRequest('/auth/logout', {
    method: 'POST',
  });
  return messageResponseSchema.parse(data);
}

export async function forgotPassword(
  payload: ForgotPasswordRequest,
): Promise<MessageResponse> {
  const data = await apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return messageResponseSchema.parse(data);
}

export async function resetPassword(
  payload: ResetPasswordRequest,
): Promise<MessageResponse> {
  const data = await apiRequest('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return messageResponseSchema.parse(data);
}

export async function getCurrentUser(
  accessToken: string,
): Promise<AuthMeResponse> {
  const data = await apiRequest('/auth/me', {
    method: 'GET',
    accessToken,
  });
  return authMeResponseSchema.parse(data);
}

export async function updateProfile(
  accessToken: string,
  payload: UpdateProfileRequest,
): Promise<AuthMeResponse> {
  const data = await apiRequest('/users/me', {
    method: 'PATCH',
    accessToken,
    body: JSON.stringify(payload),
  });
  return authMeResponseSchema.parse(data);
}

export async function changePassword(
  accessToken: string,
  payload: ChangePasswordRequest,
): Promise<MessageResponse> {
  const data = await apiRequest('/users/me/change-password', {
    method: 'POST',
    accessToken,
    body: JSON.stringify(payload),
  });
  return messageResponseSchema.parse(data);
}

export async function listAdminUsers(
  authenticatedRequest: AuthenticatedRequestFn,
  query: Partial<AdminUsersQuery>,
): Promise<AdminUsersListResponse> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.role) params.set('role', query.role);
  if (query.status) params.set('status', query.status);
  if (query.cinemaId) params.set('cinemaId', query.cinemaId);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));

  const qs = params.toString();
  const data = await authenticatedRequest(`/admin/users${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
  return adminUsersListResponseSchema.parse(data);
}

export async function createAdminUser(
  authenticatedRequest: AuthenticatedRequestFn,
  payload: AdminCreateUserRequest,
): Promise<AdminUserResponse> {
  const data = await authenticatedRequest('/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return adminUserResponseSchema.parse(data);
}

export async function updateAdminUser(
  authenticatedRequest: AuthenticatedRequestFn,
  userId: string,
  payload: AdminUpdateUserRequest,
): Promise<AdminUserResponse> {
  const data = await authenticatedRequest(`/admin/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return adminUserResponseSchema.parse(data);
}

export async function updateAdminUserStatus(
  authenticatedRequest: AuthenticatedRequestFn,
  userId: string,
  payload: AdminUpdateUserStatusRequest,
): Promise<AdminUserResponse> {
  const data = await authenticatedRequest(`/admin/users/${userId}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return adminUserResponseSchema.parse(data);
}

const cinemaSummaryListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
    }),
  ),
});

export async function listCinemasForAssignment(
  authenticatedRequest: AuthenticatedRequestFn,
): Promise<Array<{ id: string; name: string }>> {
  try {
    const data = await authenticatedRequest('/cinemas?limit=100', {
      method: 'GET',
    });
    return cinemaSummaryListSchema.parse(data).data;
  } catch {
    return [];
  }
}

export async function getAuthProviders(): Promise<AuthProvidersResponse> {
  const data = await apiRequest('/auth/providers', { method: 'GET' });
  return authProvidersResponseSchema.parse(data);
}

export async function getOAuthAccounts(
  authenticatedRequest: AuthenticatedRequestFn,
): Promise<OAuthAccountsResponse> {
  const data = await authenticatedRequest('/users/me/oauth-accounts', {
    method: 'GET',
  });
  return oauthAccountsResponseSchema.parse(data);
}

export async function createGoogleLinkUrl(
  authenticatedRequest: AuthenticatedRequestFn,
): Promise<GoogleLinkUrlResponse> {
  const data = await authenticatedRequest('/auth/google/link-url', {
    method: 'POST',
  });
  return googleLinkUrlResponseSchema.parse(data);
}

export async function unlinkOAuthAccount(
  authenticatedRequest: AuthenticatedRequestFn,
  provider: OAuthProvider,
): Promise<MessageResponse> {
  const data = await authenticatedRequest(
    `/users/me/oauth-accounts/${provider}`,
    {
      method: 'DELETE',
    },
  );
  return messageResponseSchema.parse(data);
}
