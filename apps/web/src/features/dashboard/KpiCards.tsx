import type { DashboardSummary } from '@fyp/shared';
import type { ReactNode } from 'react';
import { Card } from '../../components/ui';

interface Kpi {
  value: number;
  label: string;
  note: string;
  alert?: boolean;
  icon: ReactNode;
}

const icon = (d: string) => (
  <svg
    viewBox="0 0 24 24"
    className="h-4 w-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
);

export function KpiCards({ summary }: { summary: DashboardSummary }) {
  const { assets, stock, shelves } = summary;
  const attention = stock.low + stock.out + assets.faulty + assets.overdue;
  const kpis: Kpi[] = [
    {
      value: assets.total + stock.items,
      label: 'Total items',
      note: `${assets.total} equipment · ${stock.items} stock lines · ${shelves} shelves`,
      icon: icon('M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8'),
    },
    {
      value: assets.available + stock.items - stock.out,
      label: 'In store',
      note: 'Available to take out now',
      icon: icon('M9 12l2 2 4-4M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'),
    },
    {
      value: attention,
      label: 'Needs attention',
      note: `${stock.low + stock.out} low stock · ${assets.faulty} faulty · ${assets.overdue} overdue`,
      alert: attention > 0,
      icon: icon(
        'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
      ),
    },
    {
      value: assets.inUse,
      label: 'Out now',
      note: `${assets.lentAcrossBusinesses} lent to another business`,
      icon: icon(
        'M1 3h15v13H1zM16 8h4l3 3v5h-7M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
      ),
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {kpis.map((kpi) => (
        <Card key={kpi.label} className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 sm:text-sm">{kpi.label}</p>
            <span className={kpi.alert ? 'text-amber-600' : 'text-slate-400'}>{kpi.icon}</span>
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-charcoal tnum sm:text-3xl">
            {kpi.value}
          </p>
          <p
            className={`mt-1 text-xs leading-5 ${kpi.alert ? 'font-medium text-amber-700' : 'text-slate-500'}`}
          >
            {kpi.note}
          </p>
        </Card>
      ))}
    </div>
  );
}
