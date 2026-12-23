import { NfcUid, type TapResponse } from '@fyp/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useCan, useMe } from '../../api/auth';
import { useMobileTap, useReference } from '../../api/queries';
import {
  Button,
  Card,
  ErrorNote,
  Field,
  IconChip,
  inputClass,
  PageHeader,
} from '../../components/ui';
import { useNfcScan } from '../../lib/webnfc';

const SITE_KEY = 'fyp.tap.siteId';

interface TapLine {
  id: string;
  at: Date;
  uid: string;
  result?: TapResponse;
  error?: string;
}

const OUTCOME_STYLE: Record<TapResponse['outcome'], string> = {
  CHECKED_OUT: 'border-mint bg-mint-light text-mint-dark',
  CHECKED_IN: 'border-mint bg-mint-light text-mint-dark',
  TRANSFERRED: 'border-mint bg-mint-light text-mint-dark',
  INFO: 'border-slate-200 bg-slate-50 text-slate-600',
  REJECTED: 'border-rose-200 bg-rose-50 text-rose-700',
  UNKNOWN_CARD: 'border-rose-200 bg-rose-50 text-rose-700',
  UNKNOWN_TAG: 'border-amber-200 bg-amber-50 text-amber-700',
};

/**
 * The phone as a reader (Web NFC, Chrome on Android): the signed-in person taps an asset tag
 * to take it, hand it over to themselves or return it, at the site they choose.
 */
export function MobileTapPage() {
  const me = useMe().data;
  const isAdmin = useCan('admin');
  const reference = useReference();
  const tap = useMobileTap();
  const [siteId, setSiteId] = useState(() => localStorage.getItem(SITE_KEY) ?? '');
  const [lines, setLines] = useState<TapLine[]>([]);
  const [manual, setManual] = useState('');

  const send = (uid: string) => {
    if (!siteId) return;
    const id = crypto.randomUUID();
    setLines((ls) => [{ id, at: new Date(), uid }, ...ls].slice(0, 20));
    navigator.vibrate?.(60);
    tap.mutate(
      { tagUid: uid, siteId, idempotencyKey: id, tappedAt: new Date().toISOString() },
      {
        onSuccess: (result) =>
          setLines((ls) => ls.map((l) => (l.id === id ? { ...l, result } : l))),
        onError: (err) =>
          setLines((ls) => ls.map((l) => (l.id === id ? { ...l, error: err.message } : l))),
      },
    );
  };
  const nfc = useNfcScan(send);

  const chooseSite = (id: string) => {
    setSiteId(id);
    localStorage.setItem(SITE_KEY, id);
  };

  const submitManual = (e: FormEvent) => {
    e.preventDefault();
    const parsed = NfcUid.safeParse(manual);
    if (parsed.success) {
      send(parsed.data);
      setManual('');
    }
  };

  return (
    <section className="mx-auto max-w-lg space-y-6">
      <PageHeader
        title="Tap with your phone"
        description={
          me?.person ? (
            <>
              Hold an equipment tag to the back of the phone. It is recorded as{' '}
              <strong className="font-medium text-charcoal">{me.person.name}</strong> tapping their
              card at the chosen site.
            </>
          ) : (
            'Hold an equipment tag to the back of the phone to record who has it.'
          )
        }
      />
      {me && !me.person ? (
        <Card className="flex items-start gap-4 p-5 sm:p-6">
          <IconChip color="amber">
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6" />
            </svg>
          </IconChip>
          <div className="space-y-1">
            <p className="font-semibold text-charcoal">Link this login to a member of staff</p>
            <p className="text-sm text-slate-500">
              A tap records a person taking or returning equipment, and this login has no person
              linked to it yet.{' '}
              {isAdmin ? 'Link one under Admin, then come back.' : 'Ask an owner to link one.'}
            </p>
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-block pt-2 text-sm font-semibold text-mint-dark hover:underline"
              >
                Open Admin →
              </Link>
            )}
          </div>
        </Card>
      ) : (
        <>
          <Card className="space-y-4 p-4">
            <Field label="I am at">
              <select
                className={inputClass}
                value={siteId}
                onChange={(e) => chooseSite(e.target.value)}
              >
                <option value="">Choose a site…</option>
                {reference.data?.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>

            {nfc.state.status === 'unsupported' ? (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                This browser can&apos;t read NFC. Web NFC needs Chrome on Android, over HTTPS or
                localhost. You can still type a tag UID below.
              </p>
            ) : nfc.state.status === 'scanning' ? (
              <button
                type="button"
                onClick={nfc.stop}
                className="flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-mint bg-mint-light p-6 text-mint-dark"
              >
                <span className="relative flex h-4 w-4">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint opacity-75" />
                  <span className="relative inline-flex h-4 w-4 rounded-full bg-mint" />
                </span>
                <span className="text-lg font-semibold">Ready: tap a tag</span>
                <span className="text-xs">Tap here to stop</span>
              </button>
            ) : (
              <Button
                variant="primary"
                className="w-full py-4 text-base"
                disabled={!siteId}
                onClick={() => void nfc.start()}
              >
                {siteId ? 'Start scanning' : 'Choose a site first'}
              </Button>
            )}
            {nfc.state.status === 'error' && <ErrorNote error={new Error(nfc.state.message)} />}

            <form className="flex gap-2" onSubmit={submitManual}>
              <input
                aria-label="Tag UID"
                placeholder="or type a UID, e.g. 04:A2:3B:1C:5D:80:00"
                className={`${inputClass} font-mono`}
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
              <Button type="submit" disabled={!siteId || !NfcUid.safeParse(manual).success}>
                Send
              </Button>
            </form>
          </Card>

          <ul className="space-y-2" aria-live="polite">
            {lines.map((l) => (
              <li
                key={l.id}
                className={`rounded-xl border p-3 text-sm ${
                  l.result
                    ? OUTCOME_STYLE[l.result.outcome]
                    : l.error
                      ? OUTCOME_STYLE.REJECTED
                      : 'border-slate-200 text-slate-500'
                }`}
              >
                <p className="font-semibold">
                  {l.result?.message ?? l.error ?? 'Sending…'}
                  {l.result?.replayed && ' (already recorded)'}
                </p>
                <p className="font-mono text-[11px] opacity-70">
                  {l.uid} · {l.at.toLocaleTimeString()}
                  {l.result?.assetId && (
                    <>
                      {' · '}
                      <Link to={`/assets/${l.result.assetId}`} className="underline">
                        open
                      </Link>
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
