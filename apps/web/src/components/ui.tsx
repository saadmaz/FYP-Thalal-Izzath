import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { Tone } from '../lib/format';

const TONE_CLASS: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
  amber: 'bg-amber-50 text-amber-700 border-amber-200/70',
  grey: 'bg-slate-100 text-slate-600 border-slate-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200/70',
  blue: 'bg-sky-50 text-sky-700 border-sky-200/70',
};

const CHIP_CLASS = {
  mint: 'bg-mint-light text-mint-dark',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  orange: 'bg-orange-50 text-orange-500',
  blue: 'bg-sky-50 text-sky-600',
  slate: 'bg-slate-100 text-slate-600',
} as const;

/** A rounded square holding an icon, as on the prototype's cards. */
export function IconChip({
  color = 'mint',
  size = 'md',
  children,
}: {
  color?: keyof typeof CHIP_CLASS;
  size?: 'sm' | 'md';
  children: ReactNode;
}) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-xl ${CHIP_CLASS[color]} ${size === 'sm' ? 'h-8 w-8' : 'h-10 w-10'}`}
    >
      {children}
    </span>
  );
}

export const TONE_DOT: Record<Tone, string> = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  grey: 'bg-slate-400',
  rose: 'bg-rose-500',
  blue: 'bg-sky-500',
};

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONE_CLASS[tone]}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
      {children}
    </span>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-slate-200/60 bg-white shadow-card ${className}`}>
      {children}
    </div>
  );
}

/** Title row of a card: a heading on the left, optional actions on the right. */
export function CardHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] font-semibold tracking-tight text-charcoal">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** The heading every page starts with. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-charcoal sm:text-[28px] sm:leading-9">
          {title}
        </h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A heading for a section inside a page. */
export function SectionTitle({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-lg font-bold tracking-tight text-charcoal">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A row of filters: full width on a phone, side by side from small screens up. */
export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>
  );
}

/** Underlined tabs that switch between sections of a page. */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div role="tablist" className="flex gap-6 border-b border-slate-200">
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={`-mb-px border-b-2 pb-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'border-mint text-charcoal'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-charcoal'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A small two-or-three way switch, for filters such as open or resolved. */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
          className={`h-8 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
            item.id === value
              ? 'bg-white text-charcoal shadow-card'
              : 'text-slate-500 hover:text-charcoal'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** On phones a table becomes this list of rows; pair it with `<TableCard className="hidden sm:block">`. */
export function MobileList({ children }: { children: ReactNode }) {
  return <Card className="divide-y divide-slate-100 overflow-hidden sm:hidden">{children}</Card>;
}

/** A card that holds a `data-table`; it scrolls sideways on narrow screens. */
export function TableCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={`overflow-hidden ${className}`}>
      <div className="overflow-x-auto">{children}</div>
    </Card>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
};

export const BUTTON_STYLES = {
  primary:
    'bg-charcoal text-white shadow-[0_1px_2px_rgb(15_23_42/0.2),inset_0_1px_0_rgb(255_255_255/0.08)] hover:bg-slate-800',
  secondary:
    'bg-white text-charcoal border border-slate-200 shadow-card hover:bg-slate-50 hover:border-slate-300',
  danger: 'bg-white text-rose-600 border border-rose-200 shadow-card hover:bg-rose-50',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-charcoal',
};

export const BUTTON_SIZES = {
  sm: 'h-8 rounded-lg px-3 text-xs',
  md: 'h-10 rounded-xl px-4 text-sm',
};

export const buttonClass = (
  variant: keyof typeof BUTTON_STYLES = 'secondary',
  size: keyof typeof BUTTON_SIZES = 'md',
) =>
  `inline-flex shrink-0 items-center justify-center gap-1.5 font-semibold whitespace-nowrap transition disabled:pointer-events-none disabled:opacity-50 ${BUTTON_STYLES[variant]} ${BUTTON_SIZES[size]}`;

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button type="button" className={`${buttonClass(variant, size)} ${className}`} {...props} />
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p className="flex items-center gap-2 p-5 text-sm text-slate-400">
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-200 border-t-slate-500" />
      {label}
    </p>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <p
      role="alert"
      className="rounded-xl border border-rose-200/70 bg-rose-50 px-4 py-2.5 text-sm text-rose-700"
    >
      {error instanceof Error ? error.message : 'Something went wrong.'}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-slate-500">{children}</p>;
}

/** Modal built on the native <dialog> element, which handles focus and Esc. A sheet on phones. */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-full rounded-t-3xl border border-slate-200/60 bg-white p-0 shadow-pop backdrop:bg-slate-900/40 backdrop:backdrop-blur-sm sm:m-auto sm:max-w-lg sm:rounded-2xl"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
        <h3 className="text-base font-bold tracking-tight text-charcoal">{title}</h3>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="-mr-1.5 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-charcoal"
        >
          <svg
            viewBox="0 0 20 20"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m5 5 10 10M15 5 5 15" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="space-y-4 px-6 py-5">{children}</div>
    </dialog>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[13px] font-semibold text-slate-700">{label}</span>
      {children}
    </label>
  );
}

/** An equipment code with the shared "STTPS" prefix set lighter, as on the prototype. */
export function EqCode({ code, className = '' }: { code: string; className?: string }) {
  const match = /^(STTPS)(.+)$/.exec(code);
  if (!match) return <span className={`text-slate-500 ${className}`}>{code}</span>;
  return (
    <span className={`tracking-wide ${className}`}>
      <span className="text-[0.85em] text-slate-400">{match[1]}</span>
      <span className="font-medium text-slate-600">{match[2]}</span>
    </span>
  );
}

/** Text fields and selects; widths set on a page override the full width default. */
export const inputClass = 'field-input';
