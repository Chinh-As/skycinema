import {
  acceptedResponseSchema,
  authMeResponseSchema,
  authSessionResponseSchema,
  changePasswordResponseSchema,
  logoutAllResponseSchema,
  logoutResponseSchema,
  refreshResponseSchema,
  registerResponseSchema,
  resetPasswordResponseSchema,
  updateProfileResponseSchema,
  verifyEmailResponseSchema,
  type AcceptedResponse,
  type AuthMeResponse,
  type AuthSessionResponse,
  type ChangePasswordRequest,
  type ChangePasswordResponse,
  type ForgotPasswordRequest,
  type LoginRequest,
  type LogoutAllResponse,
  type LogoutResponse,
  type RefreshResponse,
  type RegisterRequest,
  type RegisterResponse,
  type ResendVerificationRequest,
  type ResetPasswordRequest,
  type ResetPasswordResponse,
  type UpdateProfileRequest,
  type UpdateProfileResponse,
  type VerifyEmailRequest,
  type VerifyEmailResponse,
} from '@skycinema/contracts';
import { apiClient } from '../../lib/api';

export async function registerAccount(
  payload: RegisterRequest,
): Promise<RegisterResponse> {
  return apiClient.post('/auth/register', payload, {
    schema: registerResponseSchema,
    skipAuthRefresh: true,
    omitAuth: true,
  });
}

export async function loginAccount(
  payload: LoginRequest,
): Promise<AuthSessionResponse> {
  return apiClient.post('/auth/login', payload, {
    schema: authSessionResponseSchema,
    skipAuthRefresh: true,
    omitAuth: true,
  });
}

export async function refreshSession(): Promise<RefreshResponse> {
  return apiClient.post('/auth/refresh', undefined, {
    schema: refreshResponseSchema,
    skipAuthRefresh: true,
    omitAuth: true,
  });
}

export async function logoutAccount(): Promise<LogoutResponse> {
  return apiClient.post('/auth/logout', undefined, {
    schema: logoutResponseSchema,
    skipAuthRefresh: true,
  });
}

export async function logoutAllDevices(
  accessToken?: string,
): Promise<LogoutAllResponse> {
  return apiClient.post('/auth/logout-all', undefined, {
    schema: logoutAllResponseSchema,
    accessToken,
  });
}

export async function getCurrentUser(
  accessToken: string,
): Promise<AuthMeResponse> {
  return apiClient.get('/auth/me', {
    schema: authMeResponseSchema,
    accessToken,
  });
}

export async function verifyEmailAccount(
  payload: VerifyEmailRequest,
): Promise<VerifyEmailResponse> {
  return apiClient.post('/auth/verify-email', payload, {
    schema: verifyEmailResponseSchema,
    skipAuthRefresh: true,
    omitAuth: true,
  });
}

export async function resendVerificationEmail(
  payload: ResendVerificationRequest,
): Promise<AcceptedResponse> {
  return apiClient.post('/auth/resend-verification', payload, {
    schema: acceptedResponseSchema,
    skipAuthRefresh: true,
    omitAuth: true,
  });
}

export async function requestPasswordReset(
  payload: ForgotPasswordRequest,
): Promise<AcceptedResponse> {
  return apiClient.post('/auth/forgot-password', payload, {
    schema: acceptedResponseSchema,
    skipAuthRefresh: true,
    omitAuth: true,
  });
}

export async function resetPasswordAccount(
  payload: ResetPasswordRequest,
): Promise<ResetPasswordResponse> {
  return apiClient.post('/auth/reset-password', payload, {
    schema: resetPasswordResponseSchema,
    skipAuthRefresh: true,
    omitAuth: true,
  });
}

export async function updateAccountProfile(
  payload: UpdateProfileRequest,
  accessToken?: string,
): Promise<UpdateProfileResponse> {
  return apiClient.patch('/auth/profile', payload, {
    schema: updateProfileResponseSchema,
    accessToken,
  });
}

export async function changeAccountPassword(
  payload: ChangePasswordRequest,
  accessToken?: string,
): Promise<ChangePasswordResponse> {
  return apiClient.post('/auth/change-password', payload, {
    schema: changePasswordResponseSchema,
    accessToken,
  });
}
