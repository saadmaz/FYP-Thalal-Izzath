import { AssetStatus } from '@fyp/shared';
import { Link, useSearchParams } from 'react-router';
import { useAssets, useReference } from '../../api/queries';
import {
  Badge,
  Card,
  Empty,
  ErrorNote,
  Loading,
  SectionTitle,
  inputClass,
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
      <SectionTitle
        title="Assets"
        subtitle="Every tracked piece of equipment and where it is now"
      />
      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          placeholder="Search name, code or tag UID"
          className={`${inputClass} max-w-xs`}
          value={q}
          onChange={(e) => set('q', e.target.value)}
        />
        <select
          aria-label="Status"
          className={`${inputClass} w-40`}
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
          className={`${inputClass} w-48`}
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
      <Card className="overflow-x-auto">
        {assets.isPending ? (
          <Loading />
        ) : assets.data?.length === 0 ? (
          <Empty>No assets match these filters.</Empty>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3">Asset</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Used by</th>
                <th className="px-4 py-3">Holder</th>
                <th className="px-4 py-3">Where</th>
                <th className="px-4 py-3">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assets.data?.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link
                      to={`/assets/${a.id}`}
                      className="font-semibold text-charcoal hover:underline"
                    >
                      {a.name}
                    </Link>
                    <div className="font-mono text-xs text-slate-400">{a.equipmentCode}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={a.overdue ? 'rose' : STATUS_TONE[a.status]}>
                      {a.overdue ? 'Overdue' : STATUS_LABEL[a.status]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">{a.owner.name}</td>
                  <td className="px-4 py-3">{a.usingBusiness?.name ?? '—'}</td>
                  <td className="px-4 py-3">{a.holder?.name ?? '—'}</td>
                  <td className="px-4 py-3">{a.location?.name ?? a.site?.name ?? '—'}</td>
                  <td className={`px-4 py-3 ${a.overdue ? 'font-semibold text-coral' : ''}`}>
                    {a.dueBackAt && a.status === 'IN_USE' ? relativeTime(a.dueBackAt) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </section>
  );
}
