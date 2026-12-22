import { useState } from 'react';
import { useAlerts } from '../../api/queries';
import { Card, Empty, ErrorNote, Loading, PageHeader, Segmented } from '../../components/ui';
import { AlertList } from './AlertList';

export function AlertsPage() {
  const [view, setView] = useState<'active' | 'RESOLVED'>('active');
  const alerts = useAlerts(view);
  return (
    <section className="space-y-4">
      <PageHeader
        title="Alerts"
        description="Raised by the scheduler every minute. An alert closes itself once its cause is fixed."
        actions={
          <Segmented
            items={[
              { id: 'active', label: 'Open' },
              { id: 'RESOLVED', label: 'Resolved' },
            ]}
            value={view}
            onChange={setView}
          />
        }
      />
      {alerts.error && <ErrorNote error={alerts.error} />}
      <Card className="px-4 sm:px-5">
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
