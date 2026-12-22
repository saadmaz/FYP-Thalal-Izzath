import { normaliseUid } from '@fyp/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

/** The slice of Web NFC we use. It is Chrome-on-Android only and not in TypeScript's DOM lib. */
interface NdefReadingEvent extends Event {
  serialNumber: string;
}
interface NdefReader extends EventTarget {
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  onreading: ((event: NdefReadingEvent) => void) | null;
  onreadingerror: ((event: Event) => void) | null;
}
declare global {
  interface Window {
    NDEFReader?: new () => NdefReader;
  }
}

export const webNfcSupported = () => typeof window !== 'undefined' && 'NDEFReader' in window;

export type NfcScanState =
  | { status: 'idle' }
  | { status: 'scanning' }
  | { status: 'unsupported' }
  | { status: 'error'; message: string };

/**
 * Listens for NFC tags while `start()` is active and reports each UID in the stored spelling.
 * `start()` must be called from a tap or click: the browser asks for permission on first use.
 * The same UID read again within two seconds is ignored, like the USB reader's debounce.
 * With `once`, scanning stops after the first tag (for enrolling one sticker).
 */
export function useNfcScan(onUid: (uid: string) => void, { once = false } = {}) {
  const [state, setState] = useState<NfcScanState>(() =>
    webNfcSupported() ? { status: 'idle' } : { status: 'unsupported' },
  );
  const abort = useRef<AbortController | null>(null);
  const last = useRef<{ uid: string; at: number } | null>(null);
  const handler = useRef(onUid);
  useEffect(() => {
    handler.current = onUid;
  }, [onUid]);

  const stop = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setState((s) => (s.status === 'scanning' ? { status: 'idle' } : s));
  }, []);

  const start = useCallback(async () => {
    if (!window.NDEFReader) return setState({ status: 'unsupported' });
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const reader = new window.NDEFReader();
    reader.onreading = (event) => {
      if (!event.serialNumber) return;
      const uid = normaliseUid(event.serialNumber);
      const now = Date.now();
      if (last.current?.uid === uid && now - last.current.at < 2000) return;
      last.current = { uid, at: now };
      if (once) {
        controller.abort();
        setState({ status: 'idle' });
      }
      handler.current(uid);
    };
    reader.onreadingerror = () =>
      setState({
        status: 'error',
        message: 'Could not read that tag. Hold it still and try again.',
      });
    try {
      await reader.scan({ signal: controller.signal });
      setState({ status: 'scanning' });
    } catch (err) {
      const denied = err instanceof DOMException && err.name === 'NotAllowedError';
      setState({
        status: 'error',
        message: denied
          ? 'NFC permission was refused. Allow it for this site in Chrome settings.'
          : err instanceof Error
            ? err.message
            : 'NFC could not start.',
      });
    }
  }, [once]);

  useEffect(() => () => abort.current?.abort(), []);

  return { state, start, stop };
}
