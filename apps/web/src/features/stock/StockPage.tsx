import { useCan } from '../../api/auth';
import type { StockItemView } from '@fyp/shared';
import { useState } from 'react';
import { useStockItems } from '../../api/queries';
import { Badge, Button, Card, Empty, ErrorNote, Loading, SectionTitle } from '../../components/ui';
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
      <SectionTitle title="Stock" subtitle="Consumables by quantity. Low and empty items first." />
      {stock.error && <ErrorNote error={stock.error} />}
      <Card className="overflow-x-auto">
        {stock.isPending ? (
          <Loading />
        ) : items.length === 0 ? (
          <Empty>No stock items.</Empty>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">On hand</th>
                <th className="px-4 py-3">Reorder at</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Where</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-charcoal">{item.name}</p>
                    <p className="font-mono text-xs text-slate-400">{item.sku}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={STOCK_TONE[item.status]}>{STOCK_LABEL[item.status]}</Badge>
                  </td>
                  <td className="px-4 py-3 font-semibold">
                    {item.total}
                    {item.maxQty ? ` / ${item.maxQty}` : ''} {item.unit}
                  </td>
                  <td className="px-4 py-3">{item.reorderLevel}</td>
                  <td className="px-4 py-3">{item.owner?.name ?? 'Shared'}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {item.levels.map((l) => `${l.location.path} (${l.qty})`).join(', ') || '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canMove && <Button onClick={() => setSelected(item)}>Move</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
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
