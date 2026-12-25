import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminUpdateUserStatusRequest,
  AdminUpdateUserRequest,
} from '@skycinema/contracts';
import { useAuth } from '../auth/auth-context';
import {
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
  type ListAdminUsersParams,
} from './api';

export function useAdminUsers(params: ListAdminUsersParams) {
  const { accessToken, user } = useAuth();
  return useQuery({
    queryKey: ['admin-users', user?.id ?? null, params],
    queryFn: () => listAdminUsers(params, accessToken),
    enabled: Boolean(accessToken),
  });
}

export function useUpdateUserRole() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: AdminUpdateUserRequest;
    }) => updateAdminUserRole(userId, payload, accessToken),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });
}

export function useUpdateUserStatus() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: AdminUpdateUserStatusRequest;
    }) => updateAdminUserStatus(userId, payload, accessToken),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });
}
