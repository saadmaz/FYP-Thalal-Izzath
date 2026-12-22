import type { AssetSummary, RackShelf, RackStockLine } from '@fyp/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { startDrag } from '../../lib/dnd';
import { StockMovementDialog } from '../stock/StockMovementDialog';
import { Badge, Card, Empty } from '../../components/ui';
import { STATUS_LABEL, STATUS_TONE, STOCK_LABEL, STOCK_TONE, relativeTime } from '../../lib/format';
import { shelfNumber } from './shelfTone';

export function ShelfPanel({ shelf }: { shelf: RackShelf }) {
  const items = shelf.bays.flatMap((bay) => [
    ...bay.assets.map((asset) => ({ kind: 'asset' as const, bay: bay.code, asset })),
    ...bay.stock.map((line) => ({ kind: 'stock' as const, bay: bay.code, bayId: bay.id, line })),
  ]);
  return (
    <Card className="overflow-hidden">
      <header className="flex flex-col gap-4 border-b border-slate-200/80 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100 font-mono text-sm font-medium text-slate-700 tnum">
            {shelfNumber(shelf.code)}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Shelf {shelfNumber(shelf.code)}</p>
            <h3 className="text-base font-semibold text-charcoal">{shelf.name}</h3>
            {shelf.description && (
              <p className="mt-0.5 text-sm text-slate-500">{shelf.description}</p>
            )}
          </div>
        </div>
        <dl className="flex shrink-0 divide-x divide-slate-200 rounded-lg border border-slate-200 text-center">
          <div className="px-4 py-1.5">
            <dt className="text-xs text-slate-500">In store</dt>
            <dd className="text-lg font-semibold text-charcoal tnum">{shelf.counts.inStore}</dd>
          </div>
          <div className="px-4 py-1.5">
            <dt className="text-xs text-slate-500">Out</dt>
            <dd className="text-lg font-semibold text-charcoal tnum">{shelf.counts.out}</dd>
          </div>
        </dl>
      </header>
      {items.length === 0 ? (
        <Empty>This shelf is empty.</Empty>
      ) : (
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 2xl:grid-cols-3">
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
    <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-md bg-slate-100 px-1.5 font-mono text-xs font-medium text-slate-700">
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
      className={`block rounded-lg border p-4 transition-colors ${
        out
          ? 'border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-50'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
      }`}
    >
      <div className="flex gap-3">
        <BayCode code={bay} />
        <div className="min-w-0 space-y-1.5">
          <p className="line-clamp-2 text-sm font-medium text-charcoal">{asset.name}</p>
          <p className="font-mono text-xs text-slate-500">{asset.equipmentCode}</p>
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
        className="block w-full rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60"
      >
        <div className="flex gap-3">
          <BayCode code={bay} />
          <div className="min-w-0 space-y-1.5">
            <p className="line-clamp-2 text-sm font-medium text-charcoal">{line.name}</p>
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
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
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
