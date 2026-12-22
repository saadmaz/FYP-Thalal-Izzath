import { ScanResponse, type ScanRequest } from '@fyp/shared';

export interface ScanClient {
  scan(request: ScanRequest): Promise<ScanResponse>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const RETRY_DELAYS_MS = [250, 1000, 3000];

/**
 * Posts scans to the API. Network failures and 5xx are retried with the same idempotency key,
 * so a scan that reached the server before the link dropped is never recorded twice.
 */
export class HttpScanClient implements ScanClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly delays: readonly number[] = RETRY_DELAYS_MS,
  ) {}

  async scan(request: ScanRequest): Promise<ScanResponse> {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await this.fetchImpl(new URL('/v1/scans', this.baseUrl), {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(5000),
        });
        const body: unknown = await res.json().catch(() => ({}));
        if (res.ok) return ScanResponse.parse(body);
        const err = body as { code?: string; message?: string };
        const apiError = new ApiError(
          res.status,
          err.code ?? 'HTTP_ERROR',
          err.message ?? res.statusText,
        );
        if (res.status < 500) throw apiError;
        throw Object.assign(apiError, { retryable: true });
      } catch (err) {
        const retryable = !(err instanceof ApiError) || 'retryable' in err;
        const delay = this.delays[attempt];
        if (!retryable || delay === undefined) throw err;
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
}
