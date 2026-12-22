import { AssetStatus } from '@fyp/shared';
import { Link, useSearchParams } from 'react-router';
import { useAssets, useReference } from '../../api/queries';
import {
  Badge,
  Empty,
  ErrorNote,
  Loading,
  inputClass,
  PageHeader,
  TableCard,
  MobileList,
} from '../../components/ui';
import { STATUS_LABEL, STATUS_TONE, relativeTime } from '../../lib/format';

export function AssetsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = AssetStatus.safeParse(params.get('status')).data;
  const ownerBusinessId = params.get('owner') ?? '';
  const overdue = params.get('overdue') === 'true';
  const reference = useReference();
  const assets = useAssets({
    ...(q && { q }),
    ...(status && { status }),
    ...(ownerBusinessId && { ownerBusinessId }),
    ...(overdue && { overdue: true }),
  });

  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  return (
    <section className="space-y-4">
      <PageHeader
        title="Assets"
        description="Every tracked piece of equipment and where it is now"
      />
      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          placeholder="Search name, code or tag UID"
          className={`${inputClass} sm:max-w-xs`}
          value={q}
          onChange={(e) => set('q', e.target.value)}
        />
        <select
          aria-label="Status"
          className={`${inputClass} sm:w-40`}
          value={status ?? ''}
          onChange={(e) => set('status', e.target.value)}
        >
          <option value="">Any status</option>
          {AssetStatus.options.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Owner"
          className={`${inputClass} sm:w-48`}
          value={ownerBusinessId}
          onChange={(e) => set('owner', e.target.value)}
        >
          <option value="">Any owner</option>
          {reference.data?.businesses.map((b) => (
            <option key={b.id} value={b.id}>
              Owned by {b.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={overdue}
            onChange={(e) => set('overdue', e.target.checked ? 'true' : '')}
          />
          Overdue only
        </label>
      </div>
      {assets.error && <ErrorNote error={assets.error} />}
      <TableCard className="hidden sm:block">
        {assets.isPending ? (
          <Loading />
        ) : assets.data?.length === 0 ? (
          <Empty>No assets match these filters.</Empty>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Status</th>
                <th>Owner</th>
                <th>Used by</th>
                <th>Holder</th>
                <th>Where</th>
                <th>Due</th>
              </tr>
            </thead>
            <tbody>
              {assets.data?.map((a) => (
                <tr key={a.id}>
                  <td className="min-w-48 whitespace-normal">
                    <Link
                      to={`/assets/${a.id}`}
                      className="font-medium text-charcoal hover:underline"
                    >
                      {a.name}
                    </Link>
                    <div className="font-mono text-xs text-slate-500">{a.equipmentCode}</div>
                  </td>
                  <td>
                    <Badge tone={a.overdue ? 'rose' : STATUS_TONE[a.status]}>
                      {a.overdue ? 'Overdue' : STATUS_LABEL[a.status]}
                    </Badge>
                  </td>
                  <td>{a.owner.name}</td>
                  <td>{a.usingBusiness?.name ?? '—'}</td>
                  <td>{a.holder?.name ?? '—'}</td>
                  <td>{a.location?.name ?? a.site?.name ?? '—'}</td>
                  <td className={`${a.overdue ? 'font-semibold text-coral' : ''}`}>
                    {a.dueBackAt && a.status === 'IN_USE' ? relativeTime(a.dueBackAt) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      {assets.data && assets.data.length > 0 && (
        <MobileList>
          {assets.data.map((a) => (
            <Link key={a.id} to={`/assets/${a.id}`} className="block px-4 py-3 active:bg-slate-50">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-charcoal">{a.name}</p>
                  <p className="font-mono text-xs text-slate-500">{a.equipmentCode}</p>
                </div>
                <Badge tone={a.overdue ? 'rose' : STATUS_TONE[a.status]}>
                  {a.overdue ? 'Overdue' : STATUS_LABEL[a.status]}
                </Badge>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {[
                  a.location?.name ?? a.site?.name,
                  a.holder?.name,
                  a.dueBackAt && a.status === 'IN_USE' ? `due ${relativeTime(a.dueBackAt)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || a.owner.name}
              </p>
            </Link>
          ))}
        </MobileList>
      )}
    </section>
  );
}
