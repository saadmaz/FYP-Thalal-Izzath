import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router';
import { useCan, useLogout, useMe } from '../api/auth';
import { useHealth, useReference } from '../api/queries';
import { ROLE_LABEL } from '../lib/format';
import { useRealtimeSync, type ActivityItem, type StreamStatus } from '../api/realtime';
import { DemoBanner } from '../demo/DemoBanner';

const icon = (d: string) => (
  <svg
    viewBox="0 0 24 24"
    className="h-[18px] w-[18px] shrink-0"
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

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Overview',
    items: [
      {
        to: '/',
        label: 'Dashboard',
        end: true,
        icon: icon('M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z'),
      },
      {
        to: '/who-has-what',
        label: 'Who has what',
        icon: icon(
          'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm13 9v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74',
        ),
      },
    ],
  },
  {
    heading: 'Inventory',
    items: [
      {
        to: '/assets',
        label: 'Assets',
        icon: icon('M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8'),
      },
      {
        to: '/stock',
        label: 'Stock',
        icon: icon('M3 7h18M3 12h18M3 17h18M7 3v18'),
      },
      {
        to: '/maintenance',
        label: 'Maintenance',
        icon: icon(
          'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z',
        ),
      },
    ],
  },
  {
    heading: 'Monitoring',
    items: [
      {
        to: '/alerts',
        label: 'Alerts',
        icon: icon('M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0'),
      },
      {
        to: '/audit',
        label: 'Audit log',
        icon: icon(
          'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 12h6M9 16h4',
        ),
      },
    ],
  },
  {
    heading: 'Tools',
    items: [
      {
        to: '/tap',
        label: 'Tap',
        icon: icon('M6 8.3a6 6 0 0 1 0 7.4M9.5 6a10 10 0 0 1 0 12M13 3.5a14 14 0 0 1 0 17'),
      },
      {
        to: '/data',
        label: 'Import / export',
        icon: icon('M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2'),
      },
    ],
  },
];

const ADMIN: NavItem = {
  to: '/admin',
  label: 'Admin',
  icon: icon('M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6l-8-3Zm-3 9 2 2 4-4'),
};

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
  const setMenuOpen = (open: boolean) => setMenuPath(open ? pathname : undefined);

  return (
    <div className="min-h-dvh">
      <DemoBanner />
      <div className="lg:flex">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 lg:block">
          <Sidebar />
        </aside>

        {menuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-charcoal/50 backdrop-blur-[2px]"
              onClick={() => setMenuOpen(false)}
            />
            <div className="relative h-full w-72 max-w-[85vw] shadow-pop">
              <Sidebar />
            </div>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur supports-[backdrop-filter]:bg-white/70">
            <div className="flex h-14 items-center gap-3 px-4 sm:px-6 lg:px-8">
              <button
                type="button"
                aria-label="Open menu"
                className="-ml-1.5 grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
                onClick={() => setMenuOpen(true)}
              >
                {icon('M4 6h16M4 12h16M4 18h16')}
              </button>
              <OrgName className="lg:hidden" />
              <div className="ml-auto flex items-center gap-3">
                {health.isError && (
                  <span className="rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-600/20 ring-inset">
                    API unreachable
                  </span>
                )}
                <LiveIndicator status={status} />
                <AccountMenu />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[90rem] space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-8 lg:px-8">
            <Outlet context={{ activity } satisfies LayoutContext} />
          </main>
        </div>
      </div>
    </div>
  );
}

function OrgName({ className = '' }: { className?: string }) {
  const reference = useReference();
  return (
    <span className={`truncate text-sm font-semibold text-charcoal ${className}`}>
      {reference.data?.org.name ?? 'Equipment Tracker'}
    </span>
  );
}

function Sidebar() {
  const reference = useReference();
  const isAdmin = useCan('admin');
  const groups = isAdmin ? [...NAV, { heading: 'Settings', items: [ADMIN] }] : NAV;
  return (
    <div className="flex h-full flex-col bg-charcoal text-slate-300">
      <div className="flex h-14 items-center gap-3 border-b border-white/10 px-5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-mint text-white">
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
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-semibold text-white">
            {reference.data?.org.name ?? 'Equipment Tracker'}
          </p>
          <p className="truncate text-xs text-slate-400">Equipment custody</p>
        </div>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {groups.map((group) => (
          <div key={group.heading}>
            <p className="px-3 pb-1.5 text-[11px] font-medium tracking-wider text-slate-500 uppercase">
              {group.heading}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `group relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-white/10 text-white'
                          : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-teal-400" />
                        )}
                        {item.icon}
                        {item.label}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}

function AccountMenu() {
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
    <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
      <Link
        to="/account"
        title="Your account and two-factor sign-in"
        className="flex items-center gap-2.5 rounded-lg py-1 pr-2 pl-1 hover:bg-slate-100"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
          {initials}
        </span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block max-w-[14rem] truncate text-sm font-medium text-charcoal">
            {name}
          </span>
          <span className="block text-xs text-slate-500">{ROLE_LABEL[me.role]}</span>
        </span>
      </Link>
      <button
        type="button"
        title="Sign out"
        aria-label="Sign out"
        className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-charcoal"
        onClick={() => logout.mutate()}
      >
        {icon('M15 17l5-5-5-5M20 12H9M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7')}
      </button>
    </div>
  );
}

function LiveIndicator({ status }: { status: StreamStatus }) {
  const [dot, label] = {
    open: ['bg-emerald-500', 'Live'],
    connecting: ['bg-slate-300', 'Connecting'],
    reconnecting: ['bg-amber-500', 'Reconnecting'],
  }[status];
  return (
    <span
      className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:flex"
      title="Realtime updates"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
