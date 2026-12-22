import { useCan } from '../../api/auth';
import type { AlertSeverity, AlertView } from '@fyp/shared';
import { Link } from 'react-router';
import { useAckAlert } from '../../api/queries';
import { Badge, Button, ErrorNote } from '../../components/ui';
import { relativeTime, type Tone } from '../../lib/format';

const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  CRITICAL: 'Critical',
  WARNING: 'Warning',
  INFO: 'Info',
};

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
          <li key={a.id} className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0 space-y-1">
              {a.asset ? (
                <Link
                  to={`/assets/${a.asset.id}`}
                  className="block text-sm font-medium text-charcoal hover:underline"
                >
                  {a.title}
                </Link>
              ) : (
                <p className="text-sm font-medium text-charcoal">{a.title}</p>
              )}
              {!compact && a.detail && <p className="text-sm text-slate-500">{a.detail}</p>}
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Badge tone={SEVERITY_TONE[a.severity]}>{SEVERITY_LABEL[a.severity]}</Badge>
                <span>
                  {a.status === 'RESOLVED' && a.resolvedAt
                    ? `Resolved ${relativeTime(a.resolvedAt)}`
                    : `Raised ${relativeTime(a.createdAt)}${a.status === 'ACKNOWLEDGED' ? ' · acknowledged' : ''}`}
                </span>
              </div>
            </div>
            {a.status === 'OPEN' && canAck && (
              <Button size="sm" disabled={ack.isPending} onClick={() => ack.mutate(a.id)}>
                Acknowledge
              </Button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
