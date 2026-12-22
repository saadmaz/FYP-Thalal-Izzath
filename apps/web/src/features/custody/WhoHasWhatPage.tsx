import type { AssetSummary } from '@fyp/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { useAssets, useReference } from '../../api/queries';
import {
  Badge,
  Card,
  Empty,
  ErrorNote,
  Loading,
  inputClass,
  PageHeader,
} from '../../components/ui';
import { relativeTime } from '../../lib/format';

export function WhoHasWhatPage() {
  const [businessId, setBusinessId] = useState('');
  const reference = useReference();
  const assets = useAssets({
    status: 'IN_USE',
    ...(businessId && { usingBusinessId: businessId }),
  });

  const byHolder = Map.groupBy(assets.data ?? [], (a) => a.holder?.id ?? 'none');
  const groups = [...byHolder.values()].sort(
    (a, b) =>
      overdueCount(b) - overdueCount(a) ||
      (a[0]?.holder?.name ?? '').localeCompare(b[0]?.holder?.name ?? ''),
  );

  return (
    <section className="space-y-4">
      <PageHeader
        title="Who has what"
        description="Equipment out right now, grouped by the person holding it"
        actions={
          <select
            aria-label="Business"
            className={`${inputClass} sm:w-56`}
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
          >
            <option value="">All businesses</option>
            {reference.data?.businesses.map((b) => (
              <option key={b.id} value={b.id}>
                Used by {b.name}
              </option>
            ))}
          </select>
        }
      />
      {assets.error && <ErrorNote error={assets.error} />}
      {assets.isPending ? (
        <Loading />
      ) : groups.length === 0 ? (
        <Card>
          <Empty>Nothing is checked out.</Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((items) => (
            <HolderCard key={items[0]!.holder?.id ?? 'none'} items={items} />
          ))}
        </div>
      )}
    </section>
  );
}

const overdueCount = (items: AssetSummary[]) => items.filter((a) => a.overdue).length;

function HolderCard({ items }: { items: AssetSummary[] }) {
  const first = items[0]!;
  const overdue = overdueCount(items);
  return (
    <Card className="p-5">
      <header className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-charcoal">{first.holder?.name ?? 'No holder'}</p>
          <p className="text-xs text-slate-500">
            {items.length} item{items.length === 1 ? '' : 's'} ·{' '}
            {first.site?.name ?? 'unknown site'}
          </p>
        </div>
        {overdue > 0 && <Badge tone="rose">{overdue} overdue</Badge>}
      </header>
      <ul className="divide-y divide-slate-100">
        {items.map((a) => (
          <li key={a.id} className="py-2 text-sm">
            <Link to={`/assets/${a.id}`} className="font-medium text-charcoal hover:underline">
              {a.name}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono">{a.equipmentCode}</span>
              {a.usingBusiness && a.usingBusiness.id !== a.owner.id && (
                <Badge tone="blue">
                  {a.owner.name} → {a.usingBusiness.name}
                </Badge>
              )}
              {a.dueBackAt && (
                <span className={a.overdue ? 'font-semibold text-coral' : ''}>
                  due {relativeTime(a.dueBackAt)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
