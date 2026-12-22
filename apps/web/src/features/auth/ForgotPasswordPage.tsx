import { PASSWORD_RESET_MINUTES } from '@fyp/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useRequestPasswordReset } from '../../api/auth';
import { Button, ErrorNote, Field, inputClass } from '../../components/ui';
import { AuthShell } from './AuthShell';

export function ForgotPasswordPage() {
  const reset = useRequestPasswordReset();
  const [email, setEmail] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    reset.mutate({ email });
  };

  if (reset.isSuccess) {
    return (
      <AuthShell title="Check your email">
        <p className="text-sm text-slate-600">
          If <strong>{email}</strong> has an account, a reset link is on its way. It works for{' '}
          {PASSWORD_RESET_MINUTES} minutes, once.
        </p>
        <Link to="/login" className="text-sm font-medium text-mint-dark hover:underline">
          Back to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="We’ll email you a link to choose a new one.">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Email">
          <input
            type="email"
            autoComplete="username"
            required
            autoFocus
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        {reset.isError && <ErrorNote error={reset.error} />}
        <Button type="submit" variant="primary" className="w-full" disabled={reset.isPending}>
          {reset.isPending ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
      <Link to="/login" className="block text-sm font-medium text-mint-dark hover:underline">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
