import {
  adminUsersListResponseSchema,
  updateProfileResponseSchema,
  type AdminUpdateUserStatusRequest,
  type AdminUserRoleRequest,
  type AdminUsersListResponse,
  type UserRole,
  type UserStatus,
} from '@skycinema/contracts';
import { apiClient } from '../../lib/api';

export interface ListAdminUsersParams {
  page?: number;
  pageSize?: number;
  search?: string;
  role?: UserRole;
  status?: UserStatus;
}

export async function listAdminUsers(
  params: ListAdminUsersParams,
  accessToken?: string | null,
): Promise<AdminUsersListResponse> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  if (params.search?.trim()) search.set('search', params.search.trim());
  if (params.role) search.set('role', params.role);
  if (params.status) search.set('status', params.status);

  return apiClient.get(`/admin/users?${search.toString()}`, {
    schema: adminUsersListResponseSchema,
    accessToken: accessToken ?? undefined,
  });
}

export async function updateAdminUserRole(
  userId: string,
  payload: AdminUserRoleRequest,
  accessToken?: string | null,
) {
  return apiClient.patch(
    `/admin/users/${encodeURIComponent(userId)}/role`,
    payload,
    {
      schema: updateProfileResponseSchema,
      accessToken: accessToken ?? undefined,
    },
  );
}

export async function updateAdminUserStatus(
  userId: string,
  payload: AdminUpdateUserStatusRequest,
  accessToken?: string | null,
) {
  return apiClient.patch(
    `/admin/users/${encodeURIComponent(userId)}/status`,
    payload,
    {
      schema: updateProfileResponseSchema,
      accessToken: accessToken ?? undefined,
    },
  );
}
