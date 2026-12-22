import { AssetDetail } from '@fyp/shared';

export async function fetchAsset(id: string, signal?: AbortSignal): Promise<AssetDetail> {
  const res = await fetch(`/v1/assets/${id}`, { signal });
  if (!res.ok) throw new Error(`API responded ${res.status}`);
  return AssetDetail.parse(await res.json());
}
