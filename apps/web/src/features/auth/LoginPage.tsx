import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useLogin, useMe } from '../../api/auth';
import { Button, Card, ErrorNote, Field, inputClass } from '../../components/ui';

/** Only same-site paths are followed after sign-in, so a crafted link can't redirect elsewhere. */
const safeNext = (next: string | null) =>
  next?.startsWith('/') && !next.startsWith('//') ? next : '/';

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  if (me.data) return <Navigate to={safeNext(params.get('next'))} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <Card className="w-full max-w-sm space-y-5 p-6">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-charcoal">Sign in</h1>
          <p className="text-sm text-slate-500">Equipment custody for every site and van.</p>
        </div>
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
        <Link to="/forgot-password" className="block text-sm text-slate-500 underline">
          Forgot your password?
        </Link>
      </Card>
    </div>
  );
}
