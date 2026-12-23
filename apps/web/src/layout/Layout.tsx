import { useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { useCan, useLogout, useMe } from '../api/auth';
import { IS_DEMO } from '../api/client';
import { useAlerts, useHealth, useReference } from '../api/queries';
import { ROLE_LABEL } from '../lib/format';
import { useRealtimeSync, type ActivityItem, type StreamStatus } from '../api/realtime';
import { DemoBanner } from '../demo/DemoBanner';

export const icon = (d: string, className = 'h-[18px] w-[18px]') => (
  <svg
    viewBox="0 0 24 24"
    className={`shrink-0 ${className}`}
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

const ICONS = {
  dashboard: 'M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z',
  people:
    'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm13 9v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74',
  assets: 'M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8',
  stock: 'M12 2 2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5',
  maintenance:
    'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z',
  alerts: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  audit:
    'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 12h6M9 16h4',
  tap: 'M6 8.3a6 6 0 0 1 0 7.4M9.5 6a10 10 0 0 1 0 12M13 3.5a14 14 0 0 1 0 17',
  data: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  admin: 'M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6l-8-3Zm-3 9 2 2 4-4',
  warehouse: 'M3 21V8l9-5 9 5v13M3 21h18M7 21v-6h10v6M7 11h10',
  search: 'm21 21-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  signOut: 'M15 17l5-5-5-5M20 12H9M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7',
};

interface NavItem {
  to: string;
  label: string;
  icon: keyof typeof ICONS;
  end?: boolean;
  badge?: 'alerts';
}

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
      { to: '/who-has-what', label: 'Who has what', icon: 'people' },
    ],
  },
  {
    heading: 'Inventory',
    items: [
      { to: '/assets', label: 'Equipment', icon: 'assets' },
      { to: '/stock', label: 'Stock', icon: 'stock' },
      { to: '/maintenance', label: 'Maintenance', icon: 'maintenance' },
    ],
  },
  {
    heading: 'Monitoring',
    items: [
      { to: '/alerts', label: 'Alerts', icon: 'alerts', badge: 'alerts' },
      { to: '/audit', label: 'Audit log', icon: 'audit' },
    ],
  },
  {
    heading: 'Tools',
    items: [
      { to: '/tap', label: 'Phone tap', icon: 'tap' },
      { to: '/data', label: 'Import / export', icon: 'data' },
    ],
  },
];

export interface LayoutContext {
  activity: ActivityItem[];
}

export const useLayoutContext = () => useOutletContext<LayoutContext>();

export function Layout() {
  const { status, activity } = useRealtimeSync();
  const health = useHealth();
  const { pathname } = useLocation();
  // The phone menu belongs to the page it was opened on, so moving to another page closes it.
  const [menuPath, setMenuPath] = useState<string>();
  const menuOpen = menuPath === pathname;

  return (
    <div className="min-h-dvh">
      <DemoBanner />
      <div className="lg:flex">
        <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 border-r border-slate-200/70 bg-white lg:block">
          <Sidebar />
        </aside>

        {menuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
              onClick={() => setMenuPath(undefined)}
            />
            <div className="relative h-full w-[280px] max-w-[85vw] bg-white shadow-pop">
              <Sidebar />
            </div>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
            <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
              <button
                type="button"
                aria-label="Open menu"
                className="-ml-1 grid h-10 w-10 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 lg:hidden"
                onClick={() => setMenuPath(pathname)}
              >
                {icon(ICONS.menu, 'h-5 w-5')}
              </button>
              <SearchBox />
              <div className="ml-auto flex items-center gap-2 sm:gap-3">
                {health.isError && (
                  <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                    API unreachable
                  </span>
                )}
                <LiveIndicator status={status} />
                <AlertsBell />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
            <Outlet context={{ activity } satisfies LayoutContext} />
          </main>
        </div>
      </div>
    </div>
  );
}

function SearchBox() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    void navigate(term ? `/assets?q=${encodeURIComponent(term)}` : '/assets');
  };
  return (
    <form onSubmit={submit} className="relative min-w-0 flex-1 sm:max-w-md" role="search">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400">
        {icon(ICONS.search, 'h-4 w-4')}
      </span>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search equipment, codes or tags"
        aria-label="Search equipment"
        className="h-10 w-full rounded-xl border border-slate-200/80 bg-slate-50/80 pr-3 pl-10 text-sm text-charcoal transition placeholder:text-slate-400 hover:border-slate-300 focus:border-mint focus:bg-white focus:ring-4 focus:ring-mint/15 focus:outline-none"
      />
    </form>
  );
}

function useOpenAlertCount() {
  return useAlerts('active').data?.length ?? 0;
}

function AlertsBell() {
  const count = useOpenAlertCount();
  return (
    <Link
      to="/alerts"
      aria-label={`Alerts${count ? `, ${count} open` : ''}`}
      className="relative grid h-10 w-10 place-items-center rounded-xl border border-slate-200/80 bg-white text-slate-600 shadow-card transition hover:bg-slate-50 hover:text-charcoal"
    >
      {icon(ICONS.alerts, 'h-[18px] w-[18px]')}
      {count > 0 && (
        <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-coral px-1 text-[10px] font-bold text-white ring-2 ring-white tnum">
          {count}
        </span>
      )}
    </Link>
  );
}

function Sidebar() {
  const reference = useReference();
  const isAdmin = useCan('admin');
  const alertCount = useOpenAlertCount();
  const groups = isAdmin
    ? [
        ...NAV,
        {
          heading: 'Settings',
          items: [{ to: '/admin', label: 'Admin', icon: 'admin' } as NavItem],
        },
      ]
    : NAV;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-charcoal text-white shadow-card">
          {icon(ICONS.warehouse, 'h-[18px] w-[18px]')}
        </span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[15px] font-bold tracking-tight text-charcoal">
            {reference.data?.org.name ?? 'Equipment Tracker'}
          </p>
          <p className="truncate text-xs font-medium text-slate-500">Inventory control</p>
        </div>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-6">
        {groups.map((group) => (
          <div key={group.heading}>
            <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {group.heading}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
                        isActive
                          ? 'bg-mint-light font-semibold text-mint-dark'
                          : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-charcoal'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className={isActive ? 'text-mint' : 'text-slate-400'}>
                          {icon(ICONS[item.icon])}
                        </span>
                        <span className="flex-1">{item.label}</span>
                        {item.badge === 'alerts' && alertCount > 0 && (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 tnum">
                            {alertCount}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <AccountCard />
    </div>
  );
}

function AccountCard() {
  const me = useMe().data;
  const logout = useLogout();
  if (!me) return null;
  const name = me.person?.name ?? me.email;
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return (
    <div className="border-t border-slate-100 p-3">
      <div className="flex items-center gap-1 rounded-xl p-1 hover:bg-slate-50">
        <Link
          to="/account"
          title="Your account and two-factor sign-in"
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-mint-light text-xs font-bold text-mint-dark ring-1 ring-mint/20">
            {initials}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold text-charcoal">{name}</span>
            <span className="block truncate text-xs text-slate-500">{ROLE_LABEL[me.role]}</span>
          </span>
        </Link>
        {!IS_DEMO && (
          <button
            type="button"
            title="Sign out"
            aria-label="Sign out"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white hover:text-charcoal"
            onClick={() => logout.mutate()}
          >
            {icon(ICONS.signOut, 'h-4 w-4')}
          </button>
        )}
      </div>
    </div>
  );
}

function LiveIndicator({ status }: { status: StreamStatus }) {
  const [cls, dot, label] = {
    open: ['border-emerald-200/70 bg-emerald-50 text-emerald-700', 'bg-emerald-500', 'Live'],
    connecting: ['border-slate-200 bg-slate-50 text-slate-500', 'bg-slate-400', 'Connecting'],
    reconnecting: ['border-amber-200 bg-amber-50 text-amber-700', 'bg-amber-500', 'Reconnecting'],
  }[status];
  return (
    <span
      className={`hidden h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold sm:inline-flex ${cls}`}
      title="Realtime updates"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
