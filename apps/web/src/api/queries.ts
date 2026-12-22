import {
  AlertView,
  AssetActionResponse,
  AssetDetail,
  AssetSummary,
  AuditPage,
  CustodyEventView,
  DashboardSummary,
  HealthResponse,
  KitActionResponse,
  KitView,
  MaintenanceDueItem,
  StockItemView,
  StockMovementResponse,
  RackView,
  ReferenceData,
  type AssetActionRequest,
  type AssetListQuery,
  type AuditQuery,
  type AddKitLineRequest,
  type AlertListQuery,
  type MaintenanceRecordRequest,
  type CreateKitRequest,
  type KitInRequest,
  type KitOutRequest,
  type StockMovementRequest,
  type MobileTapRequest,
  TapResponse,
} from '@fyp/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import { apiDelete, apiGet, apiPost, qs } from './client';

/** Query keys. Everything under 'live' is refetched when the realtime stream reports a change. */
export const keys = {
  health: ['health'] as const,
  reference: ['reference'] as const,
  live: ['live'] as const,
  summary: ['live', 'summary'] as const,
  rack: (siteId: string) => ['live', 'rack', siteId] as const,
  assets: (q: Partial<AssetListQuery>) => ['live', 'assets', q] as const,
  asset: (id: string) => ['live', 'asset', id] as const,
  history: (id: string) => ['live', 'history', id] as const,
  audit: (q: Partial<AuditQuery>) => ['live', 'audit', q] as const,
  kits: ['live', 'kits'] as const,
  stock: ['live', 'stock'] as const,
  alerts: (status: AlertListQuery['status']) => ['live', 'alerts', status] as const,
  maintenance: ['live', 'maintenance'] as const,
};

export const useHealth = () =>
  useQuery({
    queryKey: keys.health,
    queryFn: ({ signal }) => apiGet(HealthResponse, '/v1/health', signal),
    refetchInterval: 30_000,
    retry: false,
  });

export const useReference = () =>
  useQuery({
    queryKey: keys.reference,
    queryFn: ({ signal }) => apiGet(ReferenceData, '/v1/reference', signal),
    staleTime: 5 * 60_000,
  });

export const useSummary = () =>
  useQuery({
    queryKey: keys.summary,
    queryFn: ({ signal }) => apiGet(DashboardSummary, '/v1/dashboard/summary', signal),
  });

export const useRack = (siteId: string | undefined) =>
  useQuery({
    queryKey: keys.rack(siteId ?? ''),
    queryFn: ({ signal }) => apiGet(RackView, `/v1/sites/${siteId}/rack`, signal),
    enabled: Boolean(siteId),
  });

export const useAssets = (q: Partial<AssetListQuery>) =>
  useQuery({
    queryKey: keys.assets(q),
    queryFn: ({ signal }) =>
      apiGet(z.array(AssetSummary), `/v1/assets${qs({ ...q, overdue: q.overdue })}`, signal),
    placeholderData: keepPreviousData,
  });

export const useAsset = (id: string) =>
  useQuery({
    queryKey: keys.asset(id),
    queryFn: ({ signal }) => apiGet(AssetDetail, `/v1/assets/${id}`, signal),
  });

export const useAssetHistory = (id: string) =>
  useQuery({
    queryKey: keys.history(id),
    queryFn: ({ signal }) =>
      apiGet(z.array(CustodyEventView), `/v1/assets/${id}/history?limit=100`, signal),
  });

export const useAuditLog = (q: Omit<Partial<AuditQuery>, 'before' | 'limit'>) =>
  useInfiniteQuery({
    queryKey: keys.audit(q),
    queryFn: ({ signal, pageParam }) =>
      apiGet(AuditPage, `/v1/events${qs({ ...q, limit: 50, before: pageParam })}`, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });

export function useAssetAction(assetId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: AssetActionRequest) =>
      apiPost(AssetActionResponse, `/v1/assets/${assetId}/actions`, action, {
        'idempotency-key': crypto.randomUUID(),
      }),
    onSuccess: (result) => {
      client.setQueryData(keys.asset(assetId), result.asset);
      void client.invalidateQueries({ queryKey: keys.live });
    },
  });
}

export const useKits = () =>
  useQuery({
    queryKey: keys.kits,
    queryFn: ({ signal }) => apiGet(z.array(KitView), '/v1/kits', signal),
  });

export const useStockItems = () =>
  useQuery({
    queryKey: keys.stock,
    queryFn: ({ signal }) => apiGet(z.array(StockItemView), '/v1/stock-items', signal),
  });

/** A mutation that refetches every live query when it succeeds. */
function useLiveMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.live }),
  });
}

const idempotent = () => ({ 'idempotency-key': crypto.randomUUID() });

export const useCreateKit = () =>
  useLiveMutation((body: CreateKitRequest) => apiPost(KitView, '/v1/kits', body));

export const useAddKitLine = () =>
  useLiveMutation(({ kitId, line }: { kitId: string; line: AddKitLineRequest }) =>
    apiPost(KitView, `/v1/kits/${kitId}/lines`, line),
  );

export const useRemoveKitLine = () =>
  useLiveMutation(({ kitId, lineId }: { kitId: string; lineId: string }) =>
    apiDelete(KitView, `/v1/kits/${kitId}/lines/${lineId}`),
  );

export const useKitOut = () =>
  useLiveMutation(({ kitId, body }: { kitId: string; body: KitOutRequest }) =>
    apiPost(KitActionResponse, `/v1/kits/${kitId}/out`, body, idempotent()),
  );

export const useKitIn = () =>
  useLiveMutation(({ kitId, body }: { kitId: string; body: KitInRequest }) =>
    apiPost(KitActionResponse, `/v1/kits/${kitId}/in`, body, idempotent()),
  );

export const useStockMovement = () =>
  useLiveMutation(({ itemId, body }: { itemId: string; body: StockMovementRequest }) =>
    apiPost(StockMovementResponse, `/v1/stock-items/${itemId}/movements`, body, idempotent()),
  );

export const useAlerts = (status: AlertListQuery['status'] = 'active') =>
  useQuery({
    queryKey: keys.alerts(status),
    queryFn: ({ signal }) => apiGet(z.array(AlertView), `/v1/alerts${qs({ status })}`, signal),
  });

export const useAckAlert = () =>
  useLiveMutation((alertId: string) => apiPost(AlertView, `/v1/alerts/${alertId}/ack`, {}));

export const useMaintenanceDue = () =>
  useQuery({
    queryKey: keys.maintenance,
    queryFn: ({ signal }) => apiGet(z.array(MaintenanceDueItem), '/v1/maintenance/due', signal),
  });

export const useRecordService = () =>
  useLiveMutation((body: MaintenanceRecordRequest) =>
    apiPost(
      z.object({ id: z.string(), resolvedAlerts: z.number() }),
      '/v1/maintenance/records',
      body,
    ),
  );

export const useMobileTap = () =>
  useLiveMutation((body: MobileTapRequest) => apiPost(TapResponse, '/v1/taps/mobile', body));

export const useAttachTag = () =>
  useLiveMutation(({ assetId, uid }: { assetId: string; uid: string }) =>
    apiPost(AssetDetail, `/v1/assets/${assetId}/tags`, { uid }),
  );

export const useRetireTag = () =>
  useLiveMutation((tagId: string) => apiPost(AssetDetail, `/v1/tags/${tagId}/retire`, {}));
