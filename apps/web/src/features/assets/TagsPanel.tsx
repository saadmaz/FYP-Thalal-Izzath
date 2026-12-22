import { NfcUid, type AssetDetail } from '@fyp/shared';
import { useState, type FormEvent } from 'react';
import { useCan } from '../../api/auth';
import { useAttachTag, useRetireTag } from '../../api/queries';
import { Button, ErrorNote, inputClass } from '../../components/ui';
import { useNfcScan } from '../../lib/webnfc';

/**
 * The asset's NFC tags. Owners and managers enrol a new sticker here: tap it on a phone with
 * Web NFC, or type the UID that `pnpm reader:enrol` printed.
 */
export function TagsPanel({ asset }: { asset: AssetDetail }) {
  const canManage = useCan('tags.manage');
  const attach = useAttachTag();
  const retire = useRetireTag();
  const [uid, setUid] = useState('');
  const nfc = useNfcScan((scanned) => attach.mutate({ assetId: asset.id, uid: scanned }), {
    once: true,
  });
  const valid = NfcUid.safeParse(uid);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid.success)
      attach.mutate({ assetId: asset.id, uid: valid.data }, { onSuccess: () => setUid('') });
  };

  return (
    <div className="space-y-3 border-t border-slate-100 pt-4">
      <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">NFC tags</h2>
      <ul className="flex flex-wrap gap-2">
        {asset.tags.length === 0 && <li className="text-sm text-slate-400">No tag yet.</li>}
        {asset.tags.map((t) => (
          <li
            key={t.id}
            className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs ${
              t.active
                ? 'border-slate-200'
                : 'border-dashed border-slate-200 text-slate-400 line-through'
            }`}
          >
            {t.uid}
            {t.kind === 'QR' && <span className="font-sans text-slate-400">QR</span>}
            {canManage && t.active && (
              <button
                type="button"
                className="font-sans text-slate-400 hover:text-coral"
                aria-label={`Retire tag ${t.uid}`}
                disabled={retire.isPending}
                onClick={() => retire.mutate(t.id)}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {canManage && (
        <div className="space-y-2">
          <form className="flex gap-2" onSubmit={submit}>
            <input
              aria-label="New tag UID"
              placeholder="New tag UID"
              className={`${inputClass} font-mono`}
              value={uid}
              onChange={(e) => setUid(e.target.value)}
            />
            <Button type="submit" disabled={!valid.success || attach.isPending}>
              Attach
            </Button>
            {nfc.state.status !== 'unsupported' && (
              <Button
                onClick={() => (nfc.state.status === 'scanning' ? nfc.stop() : void nfc.start())}
              >
                {nfc.state.status === 'scanning' ? 'Waiting for tag…' : 'Scan with phone'}
              </Button>
            )}
          </form>
          {nfc.state.status === 'error' && <ErrorNote error={new Error(nfc.state.message)} />}
          {(attach.error ?? retire.error) && <ErrorNote error={attach.error ?? retire.error} />}
        </div>
      )}
    </div>
  );
}
