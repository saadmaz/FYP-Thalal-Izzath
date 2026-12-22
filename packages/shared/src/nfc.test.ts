import { describe, expect, it } from 'vitest';
import { MobileTapRequest, NfcUid, normaliseUid } from './nfc';

describe('NFC UIDs', () => {
  it('reads the Web NFC and ACR122U spellings as the same UID', () => {
    expect(normaliseUid('04:a2:3b:1c:5d:80:00')).toBe('04A23B1C5D8000');
    expect(NfcUid.parse(' 04a23b1c5d8000 ')).toBe('04A23B1C5D8000');
    expect(NfcUid.parse('de-ad-be-ef')).toBe('DEADBEEF');
  });

  it('rejects anything that is not 4 to 10 bytes of hex', () => {
    expect(NfcUid.safeParse('04A2').success).toBe(false);
    expect(NfcUid.safeParse('ZZZZZZZZ').success).toBe(false);
    expect(NfcUid.safeParse('0'.repeat(22)).success).toBe(false);
  });

  it('needs a site for a phone tap', () => {
    expect(
      MobileTapRequest.safeParse({ tagUid: '04:a2:3b:1c', idempotencyKey: 'phone-tap-1' }).success,
    ).toBe(false);
  });
});
