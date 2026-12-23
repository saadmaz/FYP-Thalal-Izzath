import type { DashboardSummary } from '@fyp/shared';
import type { ReactNode } from 'react';
import { Card, IconChip } from '../../components/ui';

interface Kpi {
  value: number;
  label: string;
  note: string;
  tone: 'mint' | 'amber' | 'orange' | 'blue';
  alert?: boolean;
  icon: ReactNode;
}

const icon = (d: string, className = 'h-5 w-5') => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
);

const TREND_UP = 'M22 7l-8.5 8.5-5-5L2 17M16 7h6v6';
const TREND_DOWN = 'M22 17l-8.5-8.5-5 5L2 7M16 17h6v-6';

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
      note: 'Available to take out',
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
    <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
      {kpis.map((kpi) => (
        <Card
          key={kpi.label}
          className="group p-4 transition-shadow hover:shadow-card-hover sm:p-6"
        >
          <IconChip color={kpi.tone}>{kpi.icon}</IconChip>
          <p className="mt-4 text-3xl font-bold tracking-tight text-charcoal tnum sm:text-[34px] sm:leading-10">
            {kpi.value}
          </p>
          <p className="mt-0.5 text-sm font-semibold text-slate-700">{kpi.label}</p>
          <p
            className={`mt-2 flex items-start gap-1.5 text-xs leading-5 ${kpi.alert ? 'font-medium text-coral' : 'text-slate-500'}`}
          >
            <span className={`mt-0.5 ${kpi.alert ? 'text-coral' : 'text-mint'}`}>
              {icon(kpi.alert ? TREND_DOWN : TREND_UP, 'h-3.5 w-3.5')}
            </span>
            {kpi.note}
          </p>
        </Card>
      ))}
    </div>
  );
}
