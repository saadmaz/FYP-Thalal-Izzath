import {
  Me,
  can,
  type LoginRequest,
  type PasswordResetConfirm,
  type PasswordResetRequest,
  type Permission,
} from '@fyp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiRequestError, apiGet, apiPost } from './client';

export const meKey = ['me'] as const;

/** The signed-in user, or null when there is no session. */
export const useMe = () =>
  useQuery({
    queryKey: meKey,
    queryFn: async ({ signal }) => {
      try {
        return await apiGet(Me, '/v1/auth/me', signal);
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });

export const useLogin = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginRequest) => apiPost(Me, '/v1/auth/login', body),
    onSuccess: (me) => {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] });
      client.setQueryData(meKey, me);
    },
  });
};

export const useLogout = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost(z.null(), '/v1/auth/logout', {}),
    onSettled: () => {
      client.clear();
      client.setQueryData(meKey, null);
    },
  });
};

export const useRequestPasswordReset = () =>
  useMutation({
    mutationFn: (body: PasswordResetRequest) =>
      apiPost(z.null(), '/v1/auth/password-reset/request', body),
  });

export const useConfirmPasswordReset = () =>
  useMutation({
    mutationFn: (body: PasswordResetConfirm) =>
      apiPost(z.null(), '/v1/auth/password-reset/confirm', body),
  });

/** Whether the signed-in user's role allows a permission. Hides controls the API would refuse. */
export function useCan(permission: Permission): boolean {
  const { data } = useMe();
  return data ? can(data.role, permission) : false;
}
