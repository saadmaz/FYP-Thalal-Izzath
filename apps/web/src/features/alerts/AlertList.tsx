import { useCan } from '../../api/auth';
import type { AlertSeverity, AlertType, AlertView } from '@fyp/shared';
import { Link } from 'react-router';
import { useAckAlert } from '../../api/queries';
import { Badge, Button, ErrorNote, IconChip } from '../../components/ui';
import { relativeTime, type Tone } from '../../lib/format';

const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  CRITICAL: 'Critical',
  WARNING: 'Warning',
  INFO: 'Info',
};

const TYPE_ICON: Record<AlertType, string> = {
  OVERDUE_RETURN: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  MAINTENANCE_DUE:
    'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z',
  MAINTENANCE_OVERDUE:
    'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z',
  LOW_STOCK: 'M12 2 2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5',
  FAULT_OPEN:
    'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  READER_OFFLINE:
    'M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.7M19 13a10 10 0 0 0-2.3-1.6M12 20h.01',
};

const SEVERITY_CHIP = { CRITICAL: 'rose', WARNING: 'amber', INFO: 'blue' } as const;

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
          <li key={a.id} className="flex items-start gap-3 py-3.5">
            <IconChip color={SEVERITY_CHIP[a.severity]} size="sm">
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d={TYPE_ICON[a.type]} />
              </svg>
            </IconChip>
            <div className="min-w-0 flex-1 space-y-1">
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
