import { useEffect, useState } from 'react';
import type { HealthResponse } from '@fyp/shared';
import { fetchHealth } from './api/health';
import { LiveFeed } from './components/LiveFeed';

type ApiState =
  { kind: 'loading' } | { kind: 'up'; health: HealthResponse } | { kind: 'down'; message: string };

export function App() {
  const [api, setApi] = useState<ApiState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((health) => setApi({ kind: 'up', health }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setApi({ kind: 'down', message: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-2xl p-8 shadow-card space-y-4">
        <div>
          <h1 className="text-2xl font-extrabold text-charcoal tracking-tight">
            Equipment Tracker
          </h1>
          <p className="text-sm text-slate-500">
            Shared equipment custody, location and maintenance across sites.
          </p>
        </div>
        <ApiStatus state={api} />
        {api.kind === 'up' && <LiveFeed />}
      </div>
    </main>
  );
}

function ApiStatus({ state }: { state: ApiState }) {
  if (state.kind === 'loading') {
    return <p className="text-sm text-slate-400">Checking API…</p>;
  }
  if (state.kind === 'down') {
    return (
      <p role="status" className="text-sm font-semibold text-coral">
        API unreachable: {state.message}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm font-semibold text-mint-dark">
      API online (v{state.health.version})
    </p>
  );
}
