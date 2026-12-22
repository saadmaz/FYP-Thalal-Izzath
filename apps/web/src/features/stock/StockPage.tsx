import { useCan } from '../../api/auth';
import type { StockItemView } from '@fyp/shared';
import { useState } from 'react';
import { useStockItems } from '../../api/queries';
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  Loading,
  PageHeader,
  TableCard,
  MobileList,
} from '../../components/ui';
import { STOCK_LABEL, STOCK_TONE } from '../../lib/format';
import { StockMovementDialog } from './StockMovementDialog';

export function StockPage() {
  const stock = useStockItems();
  const [selected, setSelected] = useState<StockItemView>();
  const canMove = useCan('stock.move');
  const items = [...(stock.data ?? [])].sort(
    (a, b) => rank(a) - rank(b) || a.sku.localeCompare(b.sku),
  );

  return (
    <section className="space-y-4">
      <PageHeader title="Stock" description="Consumables by quantity. Low and empty items first." />
      {stock.error && <ErrorNote error={stock.error} />}
      <TableCard className="hidden sm:block">
        {stock.isPending ? (
          <Loading />
        ) : items.length === 0 ? (
          <Empty>No stock items.</Empty>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Status</th>
                <th>On hand</th>
                <th>Reorder at</th>
                <th>Owner</th>
                <th>Where</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="min-w-56 whitespace-normal">
                    <p className="font-medium text-charcoal">{item.name}</p>
                    <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                  </td>
                  <td>
                    <Badge tone={STOCK_TONE[item.status]}>{STOCK_LABEL[item.status]}</Badge>
                  </td>
                  <td className="font-medium text-charcoal tnum">
                    {item.total}
                    {item.maxQty ? ` / ${item.maxQty}` : ''} {item.unit}
                  </td>
                  <td className="tnum">{item.reorderLevel}</td>
                  <td>{item.owner?.name ?? 'Shared'}</td>
                  <td className="text-xs text-slate-500">
                    {item.levels.map((l) => `${l.location.path} (${l.qty})`).join(', ') || '—'}
                  </td>
                  <td className="text-right">
                    {canMove && <Button onClick={() => setSelected(item)}>Move</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      {items.length > 0 && (
        <MobileList>
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium text-charcoal">{item.name}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <Badge tone={STOCK_TONE[item.status]}>{STOCK_LABEL[item.status]}</Badge>
                  <span className="tnum">
                    {item.total}
                    {item.maxQty ? ` / ${item.maxQty}` : ''} {item.unit}
                  </span>
                </p>
              </div>
              {canMove && (
                <Button size="sm" onClick={() => setSelected(item)}>
                  Move
                </Button>
              )}
            </div>
          ))}
        </MobileList>
      )}
      {selected && (
        <StockMovementDialog
          item={selected}
          locations={selected.levels.map((l) => ({
            id: l.location.id,
            label: `${l.site.name} · ${l.location.path}`,
            qty: l.qty,
          }))}
          onClose={() => setSelected(undefined)}
        />
      )}
    </section>
  );
}

const rank = (item: StockItemView) => ({ OUT: 0, LOW: 1, OK: 2 })[item.status];
