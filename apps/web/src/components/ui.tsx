import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { Tone } from '../lib/format';

const TONE_CLASS: Record<Tone, string> = {
  green: 'bg-mint-light text-mint-dark border-mint/30',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  grey: 'bg-slate-100 text-slate-600 border-slate-200',
  rose: 'bg-rose-50 text-rose-600 border-rose-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
};

export const TONE_DOT: Record<Tone, string> = {
  green: 'bg-mint',
  amber: 'bg-amber-400',
  grey: 'bg-slate-400',
  rose: 'bg-rose-500',
  blue: 'bg-blue-500',
};

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONE_CLASS[tone]}`}
    >
      {children}
    </span>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white shadow-card ${className}`}>{children}</div>;
}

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
    <div className="flex items-end justify-between gap-4">
      <div>
        <h2 className="text-lg font-bold text-charcoal">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger';
};

export function Button({ variant = 'secondary', className = '', ...props }: ButtonProps) {
  const styles = {
    primary: 'bg-charcoal text-white hover:bg-slate-800',
    secondary: 'bg-white text-charcoal border border-slate-200 hover:bg-slate-50',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  }[variant];
  return (
    <button
      type="button"
      className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <p className="p-4 text-sm text-slate-400">{label}</p>;
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
      {error instanceof Error ? error.message : 'Something went wrong.'}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="p-4 text-center text-sm text-slate-400">{children}</p>;
}

/** Modal built on the native <dialog> element, which handles focus and Esc. */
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
      className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-charcoal/40"
    >
      <div className="space-y-4 p-6">
        <h3 className="text-lg font-bold text-charcoal">{title}</h3>
        {children}
      </div>
    </dialog>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/20';
