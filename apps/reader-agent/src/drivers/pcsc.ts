import {
  PATTERNS,
  SILENCE_DETECTION_BEEP,
  isSuccess,
  ledCommand,
  type FeedbackTone,
} from './acr122u';
import type { ReaderDriver } from './types';

/**
 * The parts of `nfc-pcsc` this driver uses. Declared here because the package is native and
 * is installed only on the machine with the reader (docs/hardware.md), not in CI.
 */
export interface PcscReader {
  reader: { name: string };
  autoProcessing: boolean;
  transmit(data: Buffer, responseMaxLength: number): Promise<Buffer>;
  on(event: 'card', listener: (card: { atr?: Buffer }) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
  on(event: 'end', listener: () => void): unknown;
}
export interface PcscNfc {
  on(event: 'reader', listener: (reader: PcscReader) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
  close?(): void;
}

/** PC/SC "Get Data" pseudo-APDU: asks the reader for the UID of whatever card is on it. */
export const GET_UID = Buffer.from([0xff, 0xca, 0x00, 0x00, 0x00]);

/** Parses a Get Data response: the UID bytes followed by status 90 00. */
export function parseUidResponse(response: Buffer): string {
  const n = response.length;
  if (n < 6 || response[n - 2] !== 0x90 || response[n - 1] !== 0x00) {
    throw new Error(`reader could not read the UID (response ${response.toString('hex')})`);
  }
  return response
    .subarray(0, n - 2)
    .toString('hex')
    .toUpperCase();
}

/**
 * Drops repeat reads of the same UID within `windowMs`: a tag held near the antenna, or
 * lifted and put back by mistake, is one tap. A different UID always passes.
 */
export class Debouncer {
  private last: { uid: string; at: number } | null = null;

  constructor(
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  accept(uid: string): boolean {
    const at = this.now();
    const repeat = this.last?.uid === uid && at - this.last.at < this.windowMs;
    this.last = { uid, at };
    return !repeat;
  }
}

export interface PcscDriverOptions {
  /** Creates the NFC context; injected so tests can use a fake reader. */
  createNfc: () => Promise<PcscNfc>;
  debounceMs: number;
  log: (line: string) => void;
  /**
   * LED and buzzer feedback: `acr122u` always, `auto` when the reader's name says ACR122,
   * `none` never (the reader then only gives its own beep on every card).
   */
  feedback?: 'auto' | 'acr122u' | 'none';
}

/**
 * A USB PC/SC reader such as the ACR122U. Auto-processing is off: the driver asks for the UID
 * with Get Data itself, which works for NTAG stickers and for ISO 14443-4 staff cards alike.
 * Scans are handled one at a time, in the order they were read.
 */
export class PcscDriver implements ReaderDriver {
  readonly name = 'pcsc';
  private nfc: PcscNfc | null = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly debouncer: Debouncer;

  constructor(private readonly options: PcscDriverOptions) {
    this.debouncer = new Debouncer(options.debounceMs);
  }

  async start(onScan: (uid: string) => Promise<FeedbackTone | void>): Promise<void> {
    const { log } = this.options;
    this.nfc = await this.options.createNfc();
    this.nfc.on('error', (err) => log(`[READER] ${err.message}`));
    this.nfc.on('reader', (reader) => {
      reader.autoProcessing = false;
      const mode = this.options.feedback ?? 'auto';
      const leds = mode === 'acr122u' || (mode === 'auto' && /ACR122/i.test(reader.reader.name));
      let silenced = false;
      let warned = false;
      log(
        `[READER] ${reader.reader.name} connected${leds ? ' (LED feedback on)' : ''}. Waiting for taps.`,
      );
      // Feedback is best effort: the card may already have been lifted off the reader.
      const send = async (apdu: Buffer) => {
        try {
          return isSuccess(await reader.transmit(apdu, 2));
        } catch (err) {
          if (!warned)
            log(`[READER] feedback not shown: ${err instanceof Error ? err.message : String(err)}`);
          warned = true;
          return false;
        }
      };
      reader.on('card', () => {
        this.queue = this.queue.then(async () => {
          let uid: string;
          try {
            uid = parseUidResponse(await reader.transmit(GET_UID, 12));
          } catch (err) {
            log(`[READER] ${err instanceof Error ? err.message : String(err)}. Tap again.`);
            if (leds) await send(ledCommand(PATTERNS.error));
            return;
          }
          // Once per connection: the reader's own beep on every card would hide the result.
          if (leds && !silenced) silenced = await send(SILENCE_DETECTION_BEEP);
          if (!this.debouncer.accept(uid)) return;
          const tone = await onScan(uid);
          if (leds && tone) await send(ledCommand(PATTERNS[tone]));
        });
      });
      reader.on('error', (err) => log(`[READER] ${reader.reader.name}: ${err.message}`));
      reader.on('end', () => log(`[READER] ${reader.reader.name} disconnected.`));
    });
  }

  async stop(): Promise<void> {
    await this.queue;
    this.nfc?.close?.();
    this.nfc = null;
  }
}

/** Loads `nfc-pcsc` at run time, with install help if it is missing. */
export async function loadNfcPcsc(): Promise<PcscNfc> {
  const moduleName = 'nfc-pcsc';
  try {
    const mod = (await import(moduleName)) as { NFC: new () => PcscNfc };
    return new mod.NFC();
  } catch (err) {
    throw new Error(
      `READER_DRIVER=pcsc needs the nfc-pcsc package on this machine: ` +
        `pnpm --filter @fyp/reader-agent add nfc-pcsc (see docs/hardware.md). ` +
        `Cause: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
}
