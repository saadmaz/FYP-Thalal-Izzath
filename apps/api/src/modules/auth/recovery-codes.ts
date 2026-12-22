import { createHash, randomBytes } from 'node:crypto';
import { base32Encode } from '../../lib/totp';

/** Ten one-time codes like `k7qm2-xp4ta` (50 random bits each), shown to the user once. */
export function newRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const text = base32Encode(randomBytes(7)).slice(0, 10).toLowerCase();
    return `${text.slice(0, 5)}-${text.slice(5)}`;
  });
}

/** Case, spaces and dashes don't matter when a code is typed back. */
export const hashRecoveryCode = (code: string) =>
  createHash('sha256')
    .update(code.toLowerCase().replace(/[^a-z2-7]/g, ''))
    .digest('hex');
