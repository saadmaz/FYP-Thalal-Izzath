/**
 * Slows password guessing: after `perEmail` failures for one email (from any address), or
 * `perIp` failures from one address (for any email; higher, since a site may share one), within
 * the window, further attempts are refused until it passes.
 * In memory, so per API process; enough for one small server (HANDOFF §12).
 */
export class LoginLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly perEmail = 5,
    private readonly perIp = 20,
    private readonly windowMs = 15 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  /** Seconds until another attempt is allowed, or 0. */
  retryAfter(email: string, ip: string): number {
    let wait = 0;
    for (const [key, max] of [
      [`e:${email}`, this.perEmail],
      [`i:${ip}`, this.perIp],
    ] as const) {
      const list = this.recent(key);
      if (list.length >= max) {
        wait = Math.max(wait, Math.ceil((list[0]! + this.windowMs - this.now()) / 1000));
      }
    }
    return wait;
  }

  fail(email: string, ip: string) {
    for (const key of [`e:${email}`, `i:${ip}`])
      this.failures.set(key, [...this.recent(key), this.now()]);
  }

  succeed(email: string) {
    this.failures.delete(`e:${email}`);
  }
}
