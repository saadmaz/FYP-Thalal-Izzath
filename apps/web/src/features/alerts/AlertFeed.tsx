import { Link } from 'react-router';
import { useAlerts } from '../../api/queries';
import { Card, Empty, Loading } from '../../components/ui';
import { AlertList } from './AlertList';

const SHOWN = 5;

/** The most urgent open alerts, on the dashboard. */
export function AlertFeed() {
  const alerts = useAlerts('active');
  const list = alerts.data ?? [];
  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Alerts</h3>
        <Link to="/alerts" className="text-xs font-semibold text-mint-dark hover:underline">
          {list.length > SHOWN ? `All ${list.length}` : 'View all'}
        </Link>
      </div>
      {alerts.isPending ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty>No open alerts.</Empty>
      ) : (
        <AlertList alerts={list.slice(0, SHOWN)} compact />
      )}
    </Card>
  );
}
