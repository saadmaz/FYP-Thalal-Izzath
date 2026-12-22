import type { FeedbackTone } from './acr122u';

/**
 * A source of raw NFC UIDs: a real reader, or the simulator. `onScan` may return how the scan
 * went, which a reader with an LED and buzzer shows to the person at the rack.
 */
export interface ReaderDriver {
  readonly name: string;
  start(onScan: (uid: string) => Promise<FeedbackTone | void>): Promise<void>;
  stop(): Promise<void>;
}
