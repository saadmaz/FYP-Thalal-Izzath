import type { AssetDetail, RealtimeMessage } from '@fyp/shared';
import { useState } from 'react';
import { fetchAsset } from '../api/assets';
import { useRealtime, type StreamStatus } from '../api/realtime';

interface FeedItem {
  eventId: string;
  eventType: string;
  receivedAt: Date;
  /** Commit-to-screen delay in ms (server and browser clocks; same machine in dev). */
  latencyMs: number;
  asset: AssetDetail | null;
}

const MAX_ITEMS = 12;

const EVENT_TEXT: Record<string, string> = {
  CHECK_OUT: 'Checked out',
  CHECK_IN: 'Checked in',
  TRANSFER: 'Handed over',
  LEND: 'Lent',
  RETURN_LEND: 'Loan returned',
  MOVE_LOCATION: 'Moved',
  FAULT_REPORTED: 'Fault reported',
  SENT_FOR_REPAIR: 'Sent for repair',
  REPAIRED: 'Repaired',
  RETIRED: 'Retired',
};

/** Shows custody changes as they are committed, to demonstrate tap-to-screen updates. */
export function LiveFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);

  const status = useRealtime((message: RealtimeMessage) => {
    if (message.type !== 'asset.changed') return;
    const receivedAt = new Date();
    const item: FeedItem = {
      eventId: message.eventId,
      eventType: message.eventType,
      receivedAt,
      latencyMs: receivedAt.getTime() - new Date(message.at).getTime(),
      asset: null,
    };
    setItems((prev) => [item, ...prev].slice(0, MAX_ITEMS));
    fetchAsset(message.assetId)
      .then((asset) =>
        setItems((prev) => prev.map((i) => (i.eventId === message.eventId ? { ...i, asset } : i))),
      )
      .catch(() => undefined);
  });

  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Live activity</h2>
        <StatusDot status={status} />
      </header>
      {items.length === 0 ? (
        <p className="text-sm text-slate-400">
          Waiting for taps. Run <code className="font-mono">pnpm reader:sim</code> and tap a card,
          then a tag.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.eventId} className="py-2 text-sm flex justify-between gap-3">
              <div>
                <span className="font-semibold text-charcoal">
                  {EVENT_TEXT[item.eventType] ?? item.eventType}
                </span>{' '}
                <span className="text-slate-600">{item.asset?.name ?? '…'}</span>
                {item.asset?.holder && (
                  <span className="text-slate-400"> → {item.asset.holder.name}</span>
                )}
              </div>
              <time
                className="text-xs text-slate-400 whitespace-nowrap"
                dateTime={item.receivedAt.toISOString()}
                title={`${item.latencyMs} ms from commit`}
              >
                {item.receivedAt.toLocaleTimeString()}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StatusDot({ status }: { status: StreamStatus }) {
  const colour =
    status === 'open' ? 'bg-mint' : status === 'connecting' ? 'bg-slate-300' : 'bg-coral';
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-500">
      <span className={`h-2 w-2 rounded-full ${colour}`} />
      {status === 'open' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Reconnecting'}
    </span>
  );
}
