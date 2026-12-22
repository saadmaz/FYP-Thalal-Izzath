import { describe, expect, it } from 'vitest';
import { SecretBox } from '../src/lib/secret-box';
import {
  base32Decode,
  base32Encode,
  hotp,
  newTotpSecret,
  otpauthUrl,
  stepAt,
  totpAt,
  verifyTotp,
} from '../src/lib/totp';

describe('HOTP and TOTP', () => {
  it('matches the RFC 4226 appendix D values', () => {
    const key = Buffer.from('12345678901234567890');
    const expected = ['755224', '287082', '359152', '969429', '338314'];
    expected.forEach((code, counter) => expect(hotp(key, counter)).toBe(code));
  });

  it('matches the RFC 6238 appendix B values (SHA-1, 8 digits)', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    const vectors: [number, string][] = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ];
    for (const [seconds, code] of vectors) expect(totpAt(secret, seconds * 1000, 8)).toBe(code);
  });

  it('round-trips base32 and matches RFC 4648 examples', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    expect(base32Decode('mzxw 6ytb-oi').toString()).toBe('foobar');
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
  });

  it('accepts one step of drift and never the same step twice', () => {
    const secret = newTotpSecret();
    const now = 1_700_000_000_000;
    const code = totpAt(secret, now);
    expect(verifyTotp(secret, code, { now })).toBe(stepAt(now));
    expect(verifyTotp(secret, code, { now: now + 30_000 })).toBe(stepAt(now));
    expect(verifyTotp(secret, code, { now: now + 90_000 })).toBeNull();
    expect(verifyTotp(secret, code, { now, lastStep: stepAt(now) })).toBeNull();
    expect(verifyTotp(secret, 'abcdef', { now })).toBeNull();
  });

  it('builds the otpauth link authenticator apps read', () => {
    const url = otpauthUrl('JBSWY3DPEHPK3PXP', 'owner@sttps.example', 'STTPS');
    expect(url).toBe(
      'otpauth://totp/STTPS%3Aowner%40sttps.example?secret=JBSWY3DPEHPK3PXP&issuer=STTPS&algorithm=SHA1&digits=6&period=30',
    );
  });
});

describe('SecretBox', () => {
  it('seals and opens, with a fresh IV each time, and rejects tampering or another key', () => {
    const box = SecretBox.fromConfig(undefined);
    const a = box.seal('JBSWY3DPEHPK3PXP');
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(box.seal('JBSWY3DPEHPK3PXP')).not.toBe(a);
    expect(box.open(a)).toBe('JBSWY3DPEHPK3PXP');
    const tampered = a.slice(0, -2) + (a.endsWith('A') ? 'BB' : 'AA');
    expect(() => box.open(tampered)).toThrow();
    expect(() => new SecretBox(Buffer.alloc(32, 7)).open(a)).toThrow();
  });
});
