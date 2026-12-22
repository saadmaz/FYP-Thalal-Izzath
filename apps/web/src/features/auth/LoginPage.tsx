import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useLogin, useMe, useTotpLogin } from '../../api/auth';
import { ApiRequestError } from '../../api/client';
import { Button, ErrorNote, Field, inputClass } from '../../components/ui';
import { AuthShell } from './AuthShell';

/** Only same-site paths are followed after sign-in, so a crafted link can't redirect elsewhere. */
const safeNext = (next: string | null) =>
  next?.startsWith('/') && !next.startsWith('//') ? next : '/';

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const totp = useTotpLogin();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');

  if (me.data) return <Navigate to={safeNext(params.get('next'))} replace />;

  const challenge = login.data && 'mfaRequired' in login.data ? login.data.challenge : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (challenge) totp.mutate({ challenge, code });
  };

  const startOver = () => {
    login.reset();
    totp.reset();
    setCode('');
    setPassword('');
  };

  if (challenge) {
    const expired =
      totp.error instanceof ApiRequestError && totp.error.code === 'CHALLENGE_EXPIRED';
    return (
      <AuthShell
        title="Enter your code"
        subtitle="Open your authenticator app and type the 6-digit code for this account."
      >
        <form className="space-y-4" onSubmit={submitCode}>
          <Field label="Code">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              maxLength={20}
              className={`${inputClass} font-mono tracking-widest`}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <p className="text-xs text-slate-500">
            No phone? Type one of your recovery codes instead (like <code>k7qm2-xp4ta</code>).
          </p>
          {totp.isError && <ErrorNote error={totp.error} />}
          {expired ? (
            <Button type="button" variant="primary" className="w-full" onClick={startOver}>
              Sign in again
            </Button>
          ) : (
            <Button type="submit" variant="primary" className="w-full" disabled={totp.isPending}>
              {totp.isPending ? 'Checking…' : 'Sign in'}
            </Button>
          )}
        </form>
        <button
          type="button"
          className="text-sm font-medium text-mint-dark hover:underline"
          onClick={startOver}
        >
          Use a different account
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Sign in" subtitle="Use the email and password your owner set up for you.">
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
        <Field label="Password">
          <input
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {login.isError && <ErrorNote error={login.error} />}
        <Button type="submit" variant="primary" className="w-full" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <Link
        to="/forgot-password"
        className="block text-sm font-medium text-mint-dark hover:underline"
      >
        Forgot your password?
      </Link>
    </AuthShell>
  );
}
