import { useCan } from '../../api/auth';
import type { AlertSeverity, AlertView } from '@fyp/shared';
import { Link } from 'react-router';
import { useAckAlert } from '../../api/queries';
import { Badge, ErrorNote } from '../../components/ui';
import { relativeTime, type Tone } from '../../lib/format';

const SEVERITY_TONE: Record<AlertSeverity, Tone> = {
  CRITICAL: 'rose',
  WARNING: 'amber',
  INFO: 'blue',
};

export function AlertList({ alerts, compact = false }: { alerts: AlertView[]; compact?: boolean }) {
  const ack = useAckAlert();
  const canAck = useCan('alerts.ack');
  return (
    <>
      {ack.error && <ErrorNote error={ack.error} />}
      <ul className="divide-y divide-slate-100">
        {alerts.map((a) => (
          <li key={a.id} className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={SEVERITY_TONE[a.severity]}>{a.severity}</Badge>
                {a.asset ? (
                  <Link
                    to={`/assets/${a.asset.id}`}
                    className="text-sm font-semibold text-charcoal hover:underline"
                  >
                    {a.title}
                  </Link>
                ) : (
                  <span className="text-sm font-semibold text-charcoal">{a.title}</span>
                )}
              </div>
              {!compact && a.detail && <p className="text-xs text-slate-500">{a.detail}</p>}
              <p className="text-[11px] text-slate-400">
                {a.status === 'RESOLVED' && a.resolvedAt
                  ? `Resolved ${relativeTime(a.resolvedAt)}`
                  : `Raised ${relativeTime(a.createdAt)}${a.status === 'ACKNOWLEDGED' ? ' · acknowledged' : ''}`}
              </p>
            </div>
            {a.status === 'OPEN' && canAck && (
              <button
                type="button"
                className="shrink-0 rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                disabled={ack.isPending}
                onClick={() => ack.mutate(a.id)}
              >
                Acknowledge
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
