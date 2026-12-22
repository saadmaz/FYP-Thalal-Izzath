import {
  LoginResponse,
  Me,
  RecoveryCodesResponse,
  TotpSetupResponse,
  can,
  type Me as MeT,
  type TotpLoginRequest,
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
    mutationFn: (body: LoginRequest) => apiPost(LoginResponse, '/v1/auth/login', body),
    onSuccess: (res) => {
      if (!('mfaRequired' in res)) signedIn(client, res);
    },
  });
};

/** Second sign-in step, when the password step asked for a code. */
export const useTotpLogin = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TotpLoginRequest) => apiPost(Me, '/v1/auth/login/totp', body),
    onSuccess: (me) => signedIn(client, me),
  });
};

function signedIn(client: ReturnType<typeof useQueryClient>, me: MeT) {
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] });
  client.setQueryData(meKey, me);
}

export const useTotpSetup = () =>
  useMutation({ mutationFn: () => apiPost(TotpSetupResponse, '/v1/auth/totp/setup', {}) });

export const useTotpEnable = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => apiPost(RecoveryCodesResponse, '/v1/auth/totp/enable', { code }),
    onSuccess: () => client.invalidateQueries({ queryKey: meKey }),
  });
};

export const useTotpDisable = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => apiPost(z.null(), '/v1/auth/totp/disable', { password }),
    onSuccess: () => client.invalidateQueries({ queryKey: meKey }),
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
