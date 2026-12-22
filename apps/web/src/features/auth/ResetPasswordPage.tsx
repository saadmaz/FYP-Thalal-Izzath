import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useConfirmPasswordReset } from '../../api/auth';
import { Button, ErrorNote, Field, inputClass } from '../../components/ui';
import { AuthShell } from './AuthShell';

/** The token arrives in the #fragment, which never reaches a server log or a Referer. */
const tokenFromHash = () => new URLSearchParams(window.location.hash.slice(1)).get('token');

export function ResetPasswordPage() {
  const confirm = useConfirmPasswordReset();
  const [token] = useState(tokenFromHash);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const mismatch = repeat !== '' && password !== repeat;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!token || mismatch) return;
    confirm.mutate(
      { token, password },
      // Drop the token from the address bar and history once it's spent.
      { onSuccess: () => window.history.replaceState(null, '', '/reset-password') },
    );
  };

  if (!token) {
    return (
      <AuthShell title="Reset link missing">
        <p className="text-sm text-slate-600">
          Open the link from the email in full, or ask for a new one.
        </p>
        <Link to="/forgot-password" className="text-sm font-medium text-mint-dark hover:underline">
          Ask for a new link
        </Link>
      </AuthShell>
    );
  }

  if (confirm.isSuccess) {
    return (
      <AuthShell title="Password changed">
        <p className="text-sm text-slate-600">
          You’ve been signed out on every device. Sign in with your new password.
        </p>
        <Link to="/login" className="text-sm font-medium text-mint-dark hover:underline">
          Sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" subtitle="At least 12 characters.">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="New password">
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            autoFocus
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label="Repeat it">
          <input
            type="password"
            autoComplete="new-password"
            required
            className={inputClass}
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
        </Field>
        {mismatch && <p className="text-sm text-rose-600">The two passwords don’t match.</p>}
        {confirm.isError && <ErrorNote error={confirm.error} />}
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={confirm.isPending || mismatch}
        >
          {confirm.isPending ? 'Saving…' : 'Set new password'}
        </Button>
      </form>
      {confirm.isError && (
        <Link
          to="/forgot-password"
          className="block text-sm font-medium text-mint-dark hover:underline"
        >
          Ask for a new link
        </Link>
      )}
    </AuthShell>
  );
}
