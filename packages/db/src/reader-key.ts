import { createHash, randomBytes } from 'node:crypto';

/** Reader API keys are random 32-byte secrets; the database stores only their SHA-256. */
export function hashReaderKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

export function generateReaderKey(): string {
  return `rdr_${randomBytes(32).toString('base64url')}`;
}
