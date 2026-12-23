import type { AssetSummary, RackShelf, RackStockLine } from '@fyp/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { startDrag } from '../../lib/dnd';
import { StockMovementDialog } from '../stock/StockMovementDialog';
import { Badge, Card, Empty, EqCode } from '../../components/ui';
import { STATUS_LABEL, STATUS_TONE, STOCK_LABEL, STOCK_TONE, relativeTime } from '../../lib/format';
import { shelfNumber } from './shelfTone';

export function ShelfPanel({ shelf }: { shelf: RackShelf }) {
  const items = shelf.bays.flatMap((bay) => [
    ...bay.assets.map((asset) => ({ kind: 'asset' as const, bay: bay.code, asset })),
    ...bay.stock.map((line) => ({ kind: 'stock' as const, bay: bay.code, bayId: bay.id, line })),
  ]);
  return (
    <Card className="overflow-hidden">
      <header className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-slate-50 text-center leading-none ring-1 ring-slate-200/80">
            <span>
              <span className="block text-[9px] font-bold tracking-wider text-slate-400">
                SHELF
              </span>
              <span className="text-xl font-bold text-charcoal tnum">
                {shelfNumber(shelf.code)}
              </span>
            </span>
          </span>
          <div className="min-w-0 pt-0.5">
            <h3 className="text-lg font-bold tracking-tight text-charcoal">{shelf.name}</h3>
            {shelf.description && (
              <p className="mt-0.5 max-w-xl text-sm text-slate-500">{shelf.description}</p>
            )}
          </div>
        </div>
        <dl className="flex shrink-0 gap-2">
          <div className="rounded-xl bg-emerald-50 px-4 py-2 text-center">
            <dd className="text-xl font-bold text-emerald-700 tnum">{shelf.counts.inStore}</dd>
            <dt className="text-[11px] font-semibold text-emerald-700/80">In store</dt>
          </div>
          <div className="rounded-xl bg-slate-100 px-4 py-2 text-center">
            <dd className="text-xl font-bold text-slate-700 tnum">{shelf.counts.out}</dd>
            <dt className="text-[11px] font-semibold text-slate-500">Out</dt>
          </div>
        </dl>
      </header>
      {items.length === 0 ? (
        <Empty>This shelf is empty.</Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 bg-slate-50/50 p-4 sm:grid-cols-2 sm:p-6 2xl:grid-cols-3">
          {items.map((item) =>
            item.kind === 'asset' ? (
              <AssetBayCard key={item.asset.id} bay={item.bay} asset={item.asset} />
            ) : (
              <StockBayCard
                key={`${item.bay}-${item.line.id}`}
                bay={item.bay}
                bayId={item.bayId}
                line={item.line}
              />
            ),
          )}
        </div>
      )}
    </Card>
  );
}

function BayCode({ code }: { code: string }) {
  return (
    <span className="grid h-9 min-w-9 shrink-0 place-items-center rounded-lg bg-slate-100 px-1.5 text-xs font-bold text-slate-700 tnum">
      {code}
    </span>
  );
}

function AssetBayCard({ bay, asset }: { bay: string; asset: AssetSummary }) {
  const out = asset.status === 'IN_USE';
  const where = out
    ? (asset.site?.name ?? 'Unknown site')
    : (asset.location?.name ?? asset.site?.name ?? 'In store');
  return (
    <Link
      to={`/assets/${asset.id}`}
      draggable={asset.status === 'AVAILABLE' && !asset.kitId}
      onDragStart={(e) => startDrag(e, { kind: 'asset', id: asset.id, name: asset.name })}
      title={asset.status === 'AVAILABLE' ? 'Drag onto a crate to pack it' : undefined}
      className={`block rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-card-hover ${
        out
          ? 'border-dashed border-slate-300 bg-slate-50'
          : 'border-slate-200/70 border-t-[3px] border-t-emerald-500 bg-white shadow-card'
      }`}
    >
      <div className="flex gap-3">
        <BayCode code={bay} />
        <div className="min-w-0 space-y-1.5">
          <p className="line-clamp-2 text-sm font-semibold text-charcoal">{asset.name}</p>
          <EqCode code={asset.equipmentCode} className="block text-xs" />
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={asset.overdue ? 'rose' : STATUS_TONE[asset.status]}>
              {asset.overdue ? 'Overdue' : STATUS_LABEL[asset.status]}
            </Badge>
            <span className="text-xs text-slate-500">{asset.owner.name}</span>
          </div>
        </div>
      </div>
      <dl className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-slate-500">Where</dt>
          <dd className="truncate text-right font-medium text-slate-700">{where}</dd>
        </div>
        {asset.holder && (
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Holder</dt>
            <dd className="truncate text-right font-medium text-slate-700">{asset.holder.name}</dd>
          </div>
        )}
        {asset.usingBusiness && asset.usingBusiness.id !== asset.owner.id && (
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Used by</dt>
            <dd className="truncate text-right font-medium text-sky-700">
              {asset.usingBusiness.name}
            </dd>
          </div>
        )}
        {asset.dueBackAt && out && (
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Due</dt>
            <dd
              className={`text-right font-medium ${asset.overdue ? 'text-coral' : 'text-slate-700'}`}
            >
              {relativeTime(asset.dueBackAt)}
            </dd>
          </div>
        )}
      </dl>
    </Link>
  );
}

function StockBayCard({ bay, bayId, line }: { bay: string; bayId: string; line: RackStockLine }) {
  const [open, setOpen] = useState(false);
  const pct = line.maxQty ? Math.min(100, Math.round((line.qty / line.maxQty) * 100)) : null;
  const bar = { OK: 'bg-emerald-500', LOW: 'bg-amber-500', OUT: 'bg-rose-500' }[line.status];
  return (
    <>
      <button
        type="button"
        draggable={line.qty > 0}
        onDragStart={(e) =>
          startDrag(e, {
            kind: 'stock',
            id: line.id,
            name: line.name,
            unit: line.unit,
            available: line.qty,
          })
        }
        onClick={() => setOpen(true)}
        title="Click to issue, receive or count. Drag onto a crate to pack it."
        className="block w-full rounded-2xl border border-slate-200/70 bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover"
      >
        <div className="flex gap-3">
          <BayCode code={bay} />
          <div className="min-w-0 space-y-1.5">
            <p className="line-clamp-2 text-sm font-semibold text-charcoal">{line.name}</p>
            <p className="font-mono text-xs text-slate-500">{line.sku}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={STOCK_TONE[line.status]}>{STOCK_LABEL[line.status]}</Badge>
              <span className="text-xs text-slate-500">{line.owner?.name ?? 'Shared'}</span>
            </div>
          </div>
        </div>
        <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
          <div className="flex justify-between text-xs">
            <span className="font-medium text-slate-700 tnum">
              {line.qty}
              {line.maxQty ? ` / ${line.maxQty}` : ''} {line.unit}
            </span>
            <span className="text-slate-500 tnum">reorder at {line.reorderLevel}</span>
          </div>
          {pct !== null && (
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      </button>
      {open && (
        <StockMovementDialog
          item={line}
          locations={[{ id: bayId, label: `Bay ${bay}`, qty: line.qty }]}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
