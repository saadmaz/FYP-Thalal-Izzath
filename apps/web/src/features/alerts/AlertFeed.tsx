import { Link } from 'react-router';
import { useAlerts } from '../../api/queries';
import { Card, CardHeader, Empty, Loading } from '../../components/ui';
import { AlertList } from './AlertList';

const SHOWN = 5;

/** The most urgent open alerts, on the dashboard. */
export function AlertFeed() {
  const alerts = useAlerts('active');
  const list = alerts.data ?? [];
  return (
    <Card>
      <CardHeader
        title="Open alerts"
        subtitle="The most urgent first"
        actions={
          <Link to="/alerts" className="text-xs font-medium text-mint-dark hover:underline">
            {list.length > SHOWN ? `View all ${list.length}` : 'View all'}
          </Link>
        }
      />
      {alerts.isPending ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty>No open alerts.</Empty>
      ) : (
        <div className="px-4 sm:px-5">
          <AlertList alerts={list.slice(0, SHOWN)} compact />
        </div>
      )}
    </Card>
  );
}
