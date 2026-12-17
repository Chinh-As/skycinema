import {
  authMeResponseSchema,
  authSessionResponseSchema,
  messageResponseSchema,
  registerResponseSchema,
  type AuthMeResponse,
  type AuthSessionResponse,
  type ChangePasswordRequest,
  type ForgotPasswordRequest,
  type LoginRequest,
  type MessageResponse,
  type RegisterRequest,
  type RegisterResponse,
  type ResendVerificationRequest,
  type ResetPasswordRequest,
  type UpdateProfileRequest,
  type VerifyEmailRequest,
} from '@skycinema/contracts';
import { apiRequest } from '@/lib/api';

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
