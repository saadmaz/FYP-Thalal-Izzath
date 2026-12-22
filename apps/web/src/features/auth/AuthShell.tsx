import type { ReactNode } from 'react';
import { DemoBanner } from '../../demo/DemoBanner';

/** The signed-out pages: a brand panel on wide screens, the form on its own on phones. */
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
    <div className="flex min-h-dvh flex-col bg-white">
      <DemoBanner />
      <div className="grid flex-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <aside className="hidden flex-col justify-between bg-charcoal p-10 text-slate-300 lg:flex">
          <Brand />
          <div className="max-w-sm space-y-3">
            <p className="text-2xl font-semibold tracking-tight text-white">
              Know where every piece of shared equipment is.
            </p>
            <p className="text-sm leading-6 text-slate-400">
              Check-outs, hand-overs, loans between businesses, crates and stock, recorded with a
              tap and kept in an audit log that can't be edited.
            </p>
          </div>
          <p className="text-xs text-slate-500">STTPS Group · Equipment custody</p>
        </aside>

        <main className="flex items-center justify-center px-5 py-12 sm:px-8">
          <div className="w-full max-w-sm space-y-8">
            <div className="lg:hidden">
              <Brand dark={false} />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight text-charcoal">{title}</h1>
              {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
            </div>
            <div className="space-y-5">{children}</div>
          </div>
        </main>
      </div>
    </div>
  );
}

function Brand({ dark = true }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-mint text-white">
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M3 21V8l9-5 9 5v13M3 21h18M7 21v-6h10v6M7 11h10" />
        </svg>
      </span>
      <span className={`text-sm font-semibold ${dark ? 'text-white' : 'text-charcoal'}`}>
        Equipment Tracker
      </span>
    </div>
  );
}
