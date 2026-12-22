import type { DashboardSummary } from '@fyp/shared';
import type { ReactNode } from 'react';
import { Card } from '../../components/ui';

interface Kpi {
  value: number;
  label: string;
  note: string;
  tone: 'mint' | 'amber' | 'rose' | 'orange';
  alert?: boolean;
  icon: ReactNode;
}

const ICON_BG = {
  mint: 'bg-mint-light text-mint-dark',
  amber: 'bg-amber-50 text-amber-500',
  rose: 'bg-rose-50 text-rose-500',
  orange: 'bg-orange-50 text-orange-500',
};

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
    <path d={d} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function KpiCards({ summary }: { summary: DashboardSummary }) {
  const { assets, stock, shelves } = summary;
  const attention = stock.low + stock.out + assets.faulty + assets.overdue;
  const kpis: Kpi[] = [
    {
      value: assets.total + stock.items,
      label: 'Total items',
      note: `${assets.total} equipment · ${stock.items} stock · ${shelves} shelves`,
      tone: 'mint',
      icon: icon('M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8'),
    },
    {
      value: assets.available + stock.items - stock.out,
      label: 'In store',
      note: 'Available inventory',
      tone: 'mint',
      icon: icon('M9 12l2 2 4-4M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'),
    },
    {
      value: attention,
      label: 'Needs attention',
      note: `${stock.low + stock.out} low stock · ${assets.faulty} faulty · ${assets.overdue} overdue`,
      tone: 'amber',
      alert: attention > 0,
      icon: icon(
        'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
      ),
    },
    {
      value: assets.inUse,
      label: 'Out now',
      note: `${assets.lentAcrossBusinesses} lent to another business`,
      tone: 'orange',
      icon: icon(
        'M1 3h15v13H1zM16 8h4l3 3v5h-7M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
      ),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {kpis.map((kpi) => (
        <Card key={kpi.label} className="space-y-3 p-6">
          <span className={`grid h-9 w-9 place-items-center rounded-lg ${ICON_BG[kpi.tone]}`}>
            {kpi.icon}
          </span>
          <div>
            <p className="text-3xl font-extrabold text-charcoal">{kpi.value}</p>
            <p className="text-sm font-semibold text-slate-600">{kpi.label}</p>
          </div>
          <p className={`text-xs ${kpi.alert ? 'font-semibold text-coral' : 'text-slate-400'}`}>
            {kpi.note}
          </p>
        </Card>
      ))}
    </div>
  );
}
