import { Link } from 'react-router';
import { Card, CardHeader, Empty } from '../../components/ui';
import { EVENT_LABEL } from '../../lib/format';
import { useLayoutContext } from '../../layout/Layout';
import type { CustodyEventType } from '@fyp/shared';
import { IS_DEMO } from '../../api/client';
import { useAsset } from '../../api/queries';
import type { ActivityItem } from '../../api/realtime';

/** Custody changes received over the realtime stream since the page opened. */
export function ActivityFeed() {
  const { activity } = useLayoutContext();
  return (
    <Card>
      <CardHeader title="Live activity" subtitle="Custody changes since this page opened" />
      {activity.length === 0 ? (
        <Empty>
          {IS_DEMO ? (
            'Taps on a reader show up here as they happen.'
          ) : (
            <>
              Waiting for taps. Run <code className="font-mono">pnpm reader:sim</code>, tap a card,
              then a tag.
            </>
          )}
        </Empty>
      ) : (
        <ul className="divide-y divide-slate-100 px-4 sm:px-5">
          {activity.map((item) => (
            <ActivityRow key={item.eventId} item={item} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ActivityRow({ item }: { item: ActivityItem }) {
  const asset = useAsset(item.assetId);
  const latency = item.receivedAt.getTime() - new Date(item.at).getTime();
  return (
    <li className="flex justify-between gap-3 py-2 text-sm">
      <div className="min-w-0">
        <span className="font-medium text-charcoal">
          {EVENT_LABEL[item.eventType as CustodyEventType] ?? item.eventType}
        </span>{' '}
        <Link to={`/assets/${item.assetId}`} className="text-slate-600 hover:underline">
          {asset.data?.name ?? '…'}
        </Link>
        {asset.data?.holder && <span className="text-slate-500"> → {asset.data.holder.name}</span>}
      </div>
      <time
        className="whitespace-nowrap text-xs text-slate-500 tnum"
        dateTime={item.receivedAt.toISOString()}
        title={`${latency} ms from commit to screen`}
      >
        {item.receivedAt.toLocaleTimeString()}
      </time>
    </li>
  );
}
