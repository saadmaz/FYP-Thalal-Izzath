import { useState } from 'react';
import { useAlerts } from '../../api/queries';
import { Card, Empty, ErrorNote, Loading, SectionTitle } from '../../components/ui';
import { AlertList } from './AlertList';

export function AlertsPage() {
  const [view, setView] = useState<'active' | 'RESOLVED'>('active');
  const alerts = useAlerts(view);
  return (
    <section className="space-y-4">
      <SectionTitle
        title="Alerts"
        subtitle="Raised by the scheduler every minute. An alert closes itself once its cause is fixed."
        actions={
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            {(['active', 'RESOLVED'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded-md px-3 py-1 text-sm font-semibold ${view === v ? 'bg-white shadow-card' : 'text-slate-500'}`}
              >
                {v === 'active' ? 'Open' : 'Resolved'}
              </button>
            ))}
          </div>
        }
      />
      {alerts.error && <ErrorNote error={alerts.error} />}
      <Card className="px-5 py-2">
        {alerts.isPending ? (
          <Loading />
        ) : alerts.data?.length === 0 ? (
          <Empty>{view === 'active' ? 'No open alerts.' : 'Nothing resolved yet.'}</Empty>
        ) : (
          <AlertList alerts={alerts.data ?? []} />
        )}
      </Card>
    </section>
  );
}
