import {
  authMeResponseSchema,
  authSessionResponseSchema,
  registerResponseSchema,
  type AuthMeResponse,
  type AuthSessionResponse,
  type LoginRequest,
  type RegisterRequest,
  type RegisterResponse,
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

export async function loginAccount(
  payload: LoginRequest,
): Promise<AuthSessionResponse> {
  const data = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return authSessionResponseSchema.parse(data);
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
