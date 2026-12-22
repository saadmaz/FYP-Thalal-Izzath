import {
  AdminPerson,
  AdminReader,
  AdminUser,
  ReaderKeyResponse,
  type CreatePersonRequest,
  type CreateReaderRequest,
  type CreateUserRequest,
  type UpdatePersonRequest,
  type UpdateReaderRequest,
  type UpdateUserRequest,
} from '@fyp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet, apiPatch, apiPost } from './client';
import { keys } from './queries';

const adminKeys = {
  users: ['admin', 'users'] as const,
  people: ['admin', 'people'] as const,
  readers: ['admin', 'readers'] as const,
};

export const useAdminUsers = () =>
  useQuery({
    queryKey: adminKeys.users,
    queryFn: ({ signal }) => apiGet(z.array(AdminUser), '/v1/admin/users', signal),
  });

export const useAdminPeople = () =>
  useQuery({
    queryKey: adminKeys.people,
    queryFn: ({ signal }) => apiGet(z.array(AdminPerson), '/v1/admin/people', signal),
  });

export const useAdminReaders = () =>
  useQuery({
    queryKey: adminKeys.readers,
    queryFn: ({ signal }) => apiGet(z.array(AdminReader), '/v1/admin/readers', signal),
  });

/** Admin changes also touch reference data (people appear in pickers), so both are refetched. */
function useAdminMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin'] });
      void client.invalidateQueries({ queryKey: keys.reference });
    },
  });
}

export const useCreateUser = () =>
  useAdminMutation((body: CreateUserRequest) => apiPost(AdminUser, '/v1/admin/users', body));
export const useUpdateUser = () =>
  useAdminMutation(({ id, body }: { id: string; body: UpdateUserRequest }) =>
    apiPatch(AdminUser, `/v1/admin/users/${id}`, body),
  );
export const useResetTotp = () =>
  useAdminMutation((id: string) => apiPost(z.null(), `/v1/admin/users/${id}/totp/reset`, {}));
export const useSetPassword = () =>
  useAdminMutation(({ id, password }: { id: string; password: string }) =>
    apiPost(z.null(), `/v1/admin/users/${id}/password`, { password }),
  );

export const useCreatePerson = () =>
  useAdminMutation((body: CreatePersonRequest) => apiPost(AdminPerson, '/v1/admin/people', body));
export const useUpdatePerson = () =>
  useAdminMutation(({ id, body }: { id: string; body: UpdatePersonRequest }) =>
    apiPatch(AdminPerson, `/v1/admin/people/${id}`, body),
  );
export const useAddCard = () =>
  useAdminMutation(({ personId, uid }: { personId: string; uid: string }) =>
    apiPost(AdminPerson, `/v1/admin/people/${personId}/cards`, { uid }),
  );
export const useRetireCard = () =>
  useAdminMutation((cardId: string) =>
    apiPost(AdminPerson, `/v1/admin/cards/${cardId}/retire`, {}),
  );

export const useCreateReader = () =>
  useAdminMutation((body: CreateReaderRequest) =>
    apiPost(ReaderKeyResponse, '/v1/admin/readers', body),
  );
export const useRotateReaderKey = () =>
  useAdminMutation((id: string) => apiPost(ReaderKeyResponse, `/v1/admin/readers/${id}/key`, {}));
export const useUpdateReader = () =>
  useAdminMutation(({ id, body }: { id: string; body: UpdateReaderRequest }) =>
    apiPatch(AdminReader, `/v1/admin/readers/${id}`, body),
  );
