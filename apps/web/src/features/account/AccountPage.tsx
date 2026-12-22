import { toDataURL } from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { useMe, useTotpDisable, useTotpEnable, useTotpSetup } from '../../api/auth';
import {
  Badge,
  Button,
  Card,
  ErrorNote,
  Field,
  SectionTitle,
  inputClass,
} from '../../components/ui';
import { ROLE_LABEL } from '../../lib/format';

export function AccountPage() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <section className="max-w-2xl space-y-4">
      <SectionTitle title="Your account" subtitle={`${me.email} · ${ROLE_LABEL[me.role]}`} />
      <TwoFactorCard enabled={me.totpEnabled} />
    </section>
  );
}

function TwoFactorCard({ enabled }: { enabled: boolean }) {
  const setup = useTotpSetup();
  const enable = useTotpEnable();
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-charcoal">Two-factor sign-in</h2>
          <p className="text-sm text-slate-500">
            After your password, sign-in asks for a code from an authenticator app on your phone
            (Google Authenticator, Microsoft Authenticator, 1Password and others).
          </p>
        </div>
        <Badge tone={enabled ? 'green' : 'grey'}>{enabled ? 'On' : 'Off'}</Badge>
      </div>

      {recoveryCodes ? (
        <RecoveryCodes codes={recoveryCodes} onDone={() => setRecoveryCodes(null)} />
      ) : enabled ? (
        <DisableForm />
      ) : setup.data ? (
        <EnrolForm
          secret={setup.data.secret}
          otpauthUrl={setup.data.otpauthUrl}
          enable={enable}
          onEnabled={(codes) => {
            setRecoveryCodes(codes);
            setup.reset();
          }}
          onCancel={() => setup.reset()}
        />
      ) : (
        <>
          {setup.isError && <ErrorNote error={setup.error} />}
          <Button variant="primary" disabled={setup.isPending} onClick={() => setup.mutate()}>
            Set up two-factor sign-in
          </Button>
        </>
      )}
    </Card>
  );
}

function EnrolForm({
  secret,
  otpauthUrl,
  enable,
  onEnabled,
  onCancel,
}: {
  secret: string;
  otpauthUrl: string;
  enable: ReturnType<typeof useTotpEnable>;
  onEnabled: (codes: string[]) => void;
  onCancel: () => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');

  useEffect(() => {
    let live = true;
    void toDataURL(otpauthUrl, { margin: 1, width: 200 }).then((url) => live && setQr(url));
    return () => {
      live = false;
    };
  }, [otpauthUrl]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    enable.mutate(code.trim(), { onSuccess: (res) => onEnabled(res.recoveryCodes) });
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-600">
        <li>
          Scan this code with the authenticator app.
          <div className="mt-2 flex flex-wrap items-center gap-4">
            {qr ? (
              <img src={qr} alt="QR code for the authenticator app" className="h-40 w-40" />
            ) : (
              <div className="h-40 w-40 animate-pulse rounded bg-slate-100" />
            )}
            <div className="text-xs text-slate-500">
              Can’t scan? Enter this key by hand:
              <code className="mt-1 block break-all font-mono text-sm text-charcoal">
                {secret.replace(/(.{4})/g, '$1 ').trim()}
              </code>
            </div>
          </div>
        </li>
        <li>
          Type the 6-digit code the app shows.
          <Field label="Code">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              pattern="\d{6}"
              maxLength={6}
              className={`${inputClass} w-40 font-mono tracking-widest`}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
        </li>
      </ol>
      {enable.isError && <ErrorNote error={enable.error} />}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={enable.isPending}>
          Turn on
        </Button>
        <Button type="button" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Two-factor sign-in is on. Keep these recovery codes somewhere safe, away from your phone.
        Each one signs you in once if you lose the phone.{' '}
        <strong>They won’t be shown again.</strong>
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 font-mono text-sm">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))}>Copy</Button>
        <Button variant="primary" onClick={onDone}>
          I’ve saved them
        </Button>
      </div>
    </div>
  );
}

function DisableForm() {
  const disable = useTotpDisable();
  const [password, setPassword] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    disable.mutate(password, { onSuccess: () => setPassword('') });
  };

  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
      <Field label="Password, to turn it off">
        <input
          type="password"
          autoComplete="current-password"
          required
          className={`${inputClass} w-64`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <Button type="submit" variant="danger" disabled={disable.isPending}>
        Turn off
      </Button>
      {disable.isError && <ErrorNote error={disable.error} />}
    </form>
  );
}
