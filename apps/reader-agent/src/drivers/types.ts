/** A source of raw NFC UIDs: a real reader, or the simulator. */
export interface ReaderDriver {
  readonly name: string;
  start(onScan: (uid: string) => Promise<void>): Promise<void>;
  stop(): Promise<void>;
}
