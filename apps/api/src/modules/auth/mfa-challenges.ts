import { randomBytes } from 'node:crypto';

interface Challenge {
  userId: string;
  email: string;
  expiresAt: number;
  attempts: number;
}

/**
 * Sign-ins that passed the password and wait for a code. In memory, like the login limiter:
 * a restart only means signing in again. Each lasts 5 minutes and allows 5 wrong codes.
 */
export class MfaChallenges {
  private readonly pending = new Map<string, Challenge>();

  constructor(
    private readonly ttlMs = 5 * 60_000,
    private readonly maxAttempts = 5,
    private readonly now: () => number = Date.now,
  ) {}

  create(userId: string, email: string): string {
    this.sweep();
    const token = randomBytes(32).toString('base64url');
    this.pending.set(token, { userId, email, expiresAt: this.now() + this.ttlMs, attempts: 0 });
    return token;
  }

  get(token: string): Challenge | null {
    const c = this.pending.get(token);
    if (!c || c.expiresAt <= this.now()) {
      this.pending.delete(token);
      return null;
    }
    return c;
  }

  /** Counts a wrong code; the challenge ends after too many. */
  fail(token: string) {
    const c = this.pending.get(token);
    if (c && ++c.attempts >= this.maxAttempts) this.pending.delete(token);
  }

  end(token: string) {
    this.pending.delete(token);
  }

  private sweep() {
    const now = this.now();
    for (const [token, c] of this.pending) if (c.expiresAt <= now) this.pending.delete(token);
  }
}
