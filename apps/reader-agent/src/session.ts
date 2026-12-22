import { randomUUID } from 'node:crypto';
import type { ScanResponse } from '@fyp/shared';
import type { ScanClient } from './api-client';

export interface SessionState {
  cardUid: string;
  personName: string;
  expiresAt: number;
}

/**
 * Card-then-tag session at one reader (HANDOFF.md §7.1). A staff card opens a session; each
 * tag tapped while it is open is that person's tap. Tags with no session only show item info.
 */
export class ReaderSession {
  private state: SessionState | null = null;

  constructor(
    private readonly client: ScanClient,
    private readonly sessionMs: number,
    private readonly now: () => number = Date.now,
    private readonly newKey: () => string = randomUUID,
  ) {}

  get current(): SessionState | null {
    if (this.state && this.now() >= this.state.expiresAt) this.state = null;
    return this.state;
  }

  end(): void {
    this.state = null;
  }

  async scan(rawUid: string): Promise<ScanResponse> {
    const uid = rawUid.trim().toUpperCase();
    const session = this.current;
    const response = await this.client.scan({
      uid,
      sessionCardUid: session?.cardUid,
      scannedAt: new Date(this.now()).toISOString(),
      idempotencyKey: this.newKey(),
    });

    if (response.kind === 'CARD') {
      this.state = {
        cardUid: uid,
        personName: response.personName,
        expiresAt: this.now() + this.sessionMs,
      };
    } else if (response.kind === 'TAG' && this.state) {
      this.state.expiresAt = this.now() + this.sessionMs;
    }
    return response;
  }
}
