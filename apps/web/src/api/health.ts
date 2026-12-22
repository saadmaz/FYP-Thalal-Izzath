import { HealthResponse } from '@fyp/shared';

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch('/v1/health', { signal });
  if (!res.ok) throw new Error(`API responded ${res.status}`);
  return HealthResponse.parse(await res.json());
}
