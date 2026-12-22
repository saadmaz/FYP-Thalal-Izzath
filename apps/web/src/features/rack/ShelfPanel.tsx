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
      <header className="flex items-start gap-4 border-b border-slate-100 p-6">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-slate-100 text-center leading-none">
          <span>
            <span className="block text-[9px] font-bold text-slate-400">SHELF</span>
            <span className="text-xl font-extrabold text-charcoal">{shelfNumber(shelf.code)}</span>
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-extrabold uppercase text-charcoal">{shelf.name}</h3>
          {shelf.description && <p className="text-sm text-slate-500">{shelf.description}</p>}
        </div>
        <dl className="flex gap-4 text-center text-xs">
          <div>
            <dt className="text-slate-400">in store</dt>
            <dd className="text-lg font-bold text-mint-dark">{shelf.counts.inStore}</dd>
          </div>
          <div>
            <dt className="text-slate-400">out</dt>
            <dd className="text-lg font-bold text-slate-600">{shelf.counts.out}</dd>
          </div>
        </dl>
      </header>
      {items.length === 0 ? (
        <Empty>This shelf is empty.</Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 xl:grid-cols-3">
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
    <span className="grid h-9 min-w-9 shrink-0 place-items-center rounded-lg bg-slate-100 px-1.5 text-xs font-bold text-charcoal">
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
      className={`block rounded-xl border p-4 transition hover:shadow-md ${
        out
          ? 'border-dashed border-slate-300 bg-slate-50'
          : 'border-slate-200 border-t-4 border-t-mint bg-white'
      }`}
    >
      <div className="flex gap-3">
        <BayCode code={bay} />
        <div className="min-w-0 space-y-1.5">
          <p className="line-clamp-2 text-sm font-bold text-charcoal">{asset.name}</p>
          <p className="font-mono text-[11px] text-slate-400">{asset.equipmentCode}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={asset.overdue ? 'rose' : STATUS_TONE[asset.status]}>
              {asset.overdue ? 'Overdue' : STATUS_LABEL[asset.status]}
            </Badge>
            <span className="text-[10px] font-semibold uppercase text-slate-400">
              {asset.owner.name}
            </span>
          </div>
        </div>
      </div>
      <dl className="mt-3 space-y-1 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">Where</dt>
          <dd className="truncate text-right font-semibold text-slate-600">{where}</dd>
        </div>
        {asset.holder && (
          <div className="flex justify-between gap-2">
            <dt className="text-slate-400">Holder</dt>
            <dd className="truncate text-right font-semibold text-slate-600">
              {asset.holder.name}
            </dd>
          </div>
        )}
        {asset.usingBusiness && asset.usingBusiness.id !== asset.owner.id && (
          <div className="flex justify-between gap-2">
            <dt className="text-slate-400">Used by</dt>
            <dd className="truncate text-right font-semibold text-blue-700">
              {asset.usingBusiness.name}
            </dd>
          </div>
        )}
        {asset.dueBackAt && out && (
          <div className="flex justify-between gap-2">
            <dt className="text-slate-400">Due</dt>
            <dd
              className={`text-right font-semibold ${asset.overdue ? 'text-coral' : 'text-slate-600'}`}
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
  const bar = { OK: 'bg-mint', LOW: 'bg-amber-400', OUT: 'bg-rose-500' }[line.status];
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
        className="block w-full rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:shadow-md"
      >
        <div className="flex gap-3">
          <BayCode code={bay} />
          <div className="min-w-0 space-y-1.5">
            <p className="line-clamp-2 text-sm font-bold text-charcoal">{line.name}</p>
            <p className="font-mono text-[11px] text-slate-400">{line.sku}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={STOCK_TONE[line.status]}>{STOCK_LABEL[line.status]}</Badge>
              <span className="text-[10px] font-semibold uppercase text-slate-400">
                {line.owner?.name ?? 'Shared'}
              </span>
            </div>
          </div>
        </div>
        <div className="mt-3 space-y-1">
          <div className="flex justify-between text-xs">
            <span className="font-semibold text-slate-600">
              {line.qty}
              {line.maxQty ? ` / ${line.maxQty}` : ''} {line.unit}
            </span>
            <span className="text-slate-400">reorder at {line.reorderLevel}</span>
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
