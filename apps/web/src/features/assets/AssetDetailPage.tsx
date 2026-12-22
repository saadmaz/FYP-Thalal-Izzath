import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ACTION_PERMISSION, can } from '@fyp/shared';
import { useMe } from '../../api/auth';
import { useAsset, useAssetHistory, useReference } from '../../api/queries';
import { Badge, Button, Card, ErrorNote, Loading } from '../../components/ui';
import { STATUS_LABEL, STATUS_TONE, dateTime, relativeTime } from '../../lib/format';
import { ACTION_LABEL, ActionDialog, type WebAction } from './ActionDialog';
import { HistoryTimeline } from './HistoryTimeline';

export function AssetDetailPage() {
  const { id = '' } = useParams();
  const asset = useAsset(id);
  const history = useAssetHistory(id);
  const reference = useReference();
  const [action, setAction] = useState<WebAction | null>(null);
  const role = useMe().data?.role;

  if (asset.error) return <ErrorNote error={asset.error} />;
  if (!asset.data) return <Loading />;
  const a = asset.data;
  // Only offer what this role may do; the API checks again, including a lead's business scope.
  const actions = a.availableActions.filter(
    (x): x is WebAction =>
      x in ACTION_LABEL && !!role && can(role, ACTION_PERMISSION[x as WebAction]),
  );

  const facts: [string, string][] = [
    ['Owner', a.owner.name],
    ['Used by', a.usingBusiness?.name ?? '—'],
    ['Holder', a.holder?.name ?? '—'],
    ['Site', a.site?.name ?? '—'],
    ['Location', a.location?.path ?? '—'],
    ['Home bay', a.homeLocation?.path ?? '—'],
    ['Type', a.assetType.name],
    ['Serial', a.serialNumber ?? '—'],
    [
      'Tags',
      a.tags
        .filter((t) => t.active)
        .map((t) => t.uid)
        .join(', ') || '—',
    ],
  ];

  return (
    <div className="space-y-6">
      <Link to="/assets" className="text-sm text-slate-500 hover:underline">
        ← All assets
      </Link>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_24rem]">
        <Card className="space-y-6 p-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs text-slate-400">{a.equipmentCode}</p>
              <h1 className="text-2xl font-extrabold text-charcoal">{a.name}</h1>
              {a.description && <p className="text-sm text-slate-500">{a.description}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
              {a.overdue && <Badge tone="rose">Overdue</Badge>}
              {a.usingBusiness && a.usingBusiness.id !== a.owner.id && (
                <Badge tone="blue">On loan</Badge>
              )}
            </div>
          </header>
          {a.dueBackAt && a.status === 'IN_USE' && (
            <p className={`text-sm ${a.overdue ? 'font-semibold text-coral' : 'text-slate-600'}`}>
              Due back {relativeTime(a.dueBackAt)} ({dateTime(a.dueBackAt)})
            </p>
          )}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs uppercase tracking-wide text-slate-400">{label}</dt>
                <dd className="font-semibold break-words text-slate-700">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {actions.length === 0 && (
              <p className="text-sm text-slate-400">No actions available.</p>
            )}
            {actions.map((x) => (
              <Button
                key={x}
                variant={x === 'RETIRED' || x === 'FAULT_REPORTED' ? 'secondary' : 'primary'}
                onClick={() => setAction(x)}
                disabled={!reference.data}
              >
                {ACTION_LABEL[x]}
              </Button>
            ))}
          </div>
        </Card>
        <Card className="p-6">
          <h2 className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-400">History</h2>
          {history.error ? (
            <ErrorNote error={history.error} />
          ) : history.data ? (
            <HistoryTimeline events={history.data} />
          ) : (
            <Loading />
          )}
        </Card>
      </div>
      {action && reference.data && (
        <ActionDialog
          action={action}
          asset={a}
          reference={reference.data}
          onClose={() => setAction(null)}
        />
      )}
    </div>
  );
}
