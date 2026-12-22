import type { ReactNode } from 'react';
import { Card } from '../../components/ui';
import { DemoBanner } from '../../demo/DemoBanner';

/** The centred card shared by the signed-out pages. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50">
      <DemoBanner />
      <div className="grid min-h-[calc(100vh-2rem)] place-items-center px-4">
        <Card className="w-full max-w-sm space-y-5 p-6">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-charcoal">{title}</h1>
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
          {children}
        </Card>
      </div>
    </div>
  );
}
