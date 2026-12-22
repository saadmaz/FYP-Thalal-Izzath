import { Link, NavLink, Outlet, useOutletContext } from 'react-router';
import { useCan, useLogout, useMe } from '../api/auth';
import { useHealth, useReference } from '../api/queries';
import { ROLE_LABEL } from '../lib/format';
import { useRealtimeSync, type ActivityItem, type StreamStatus } from '../api/realtime';
import { DemoBanner } from '../demo/DemoBanner';

const NAV = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/who-has-what', label: 'Who has what' },
  { to: '/assets', label: 'Assets' },
  { to: '/stock', label: 'Stock' },
  { to: '/maintenance', label: 'Maintenance' },
  { to: '/alerts', label: 'Alerts' },
  { to: '/audit', label: 'Audit log' },
  { to: '/tap', label: 'Tap' },
  { to: '/data', label: 'Import/export' },
];

export interface LayoutContext {
  activity: ActivityItem[];
}

export const useLayoutContext = () => useOutletContext<LayoutContext>();

export function Layout() {
  const { status, activity } = useRealtimeSync();
  const reference = useReference();
  const health = useHealth();
  const me = useMe().data;
  const logout = useLogout();
  const isAdmin = useCan('admin');
  const nav = isAdmin ? [...NAV, { to: '/admin', label: 'Admin' }] : NAV;

  return (
    <div className="min-h-screen">
      <DemoBanner />
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-6 px-6 py-3">
          <div className="flex items-center gap-3">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-mint-light text-mint-dark">
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 21V8l9-5 9 5v13M3 21h18M7 21v-6h10v6M7 11h10" />
              </svg>
            </span>
            <div className="leading-tight">
              <p className="font-extrabold tracking-tight text-charcoal">
                {reference.data?.org.name ?? 'Equipment Tracker'}
              </p>
              <p className="text-xs text-slate-400">Equipment custody</p>
            </div>
          </div>
          <nav className="flex flex-wrap gap-1">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-semibold ${
                    isActive ? 'bg-charcoal text-white' : 'text-slate-500 hover:bg-slate-100'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4 text-xs text-slate-500">
            {health.isError && <span className="font-semibold text-coral">API unreachable</span>}
            <LiveIndicator status={status} />
            {me && (
              <span className="flex items-center gap-2 border-l border-slate-200 pl-4">
                <Link
                  to="/account"
                  title="Your account and two-factor sign-in"
                  className="rounded-lg px-2 py-1 text-right leading-tight hover:bg-slate-100"
                >
                  <span className="block font-semibold text-charcoal">
                    {me.person?.name ?? me.email}
                  </span>
                  <span className="block">{ROLE_LABEL[me.role]}</span>
                </Link>
                <button
                  type="button"
                  className="rounded-lg px-2 py-1 font-semibold text-slate-500 hover:bg-slate-100"
                  onClick={() => logout.mutate()}
                >
                  Sign out
                </button>
              </span>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
        <Outlet context={{ activity } satisfies LayoutContext} />
      </main>
    </div>
  );
}

function LiveIndicator({ status }: { status: StreamStatus }) {
  const [dot, label] = {
    open: ['bg-mint', 'Live'],
    connecting: ['bg-slate-300', 'Connecting'],
    reconnecting: ['bg-coral', 'Reconnecting'],
  }[status];
  return (
    <span className="flex items-center gap-1.5" title="Realtime updates">
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
