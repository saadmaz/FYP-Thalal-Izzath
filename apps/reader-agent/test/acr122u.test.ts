import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { PATTERNS, SILENCE_DETECTION_BEEP, isSuccess, ledCommand } from '../src/drivers/acr122u';
import { GET_UID, PcscDriver, type PcscNfc } from '../src/drivers/pcsc';

describe('ACR122U pseudo-APDUs (API manual v2.04 §6.2, §6.6)', () => {
  it('builds the 9-byte LED and buzzer command', () => {
    // Green blink mask (bit 7) + green initial blink state (bit 5) = A0h; 200 ms on, 100 ms
    // off, once, buzzer during T1.
    expect([...ledCommand(PATTERNS.ok)]).toEqual([0xff, 0x00, 0x40, 0xa0, 0x04, 2, 1, 1, 0x01]);
    // Red blink mask (bit 6) + red initial blink state (bit 4) = 50h, twice, with beeps.
    expect([...ledCommand(PATTERNS.error)]).toEqual([0xff, 0x00, 0x40, 0x50, 0x04, 3, 2, 2, 0x01]);
    // Information only: no buzzer.
    expect(ledCommand(PATTERNS.info)[8]).toBe(0x00);
  });

  it('leaves the LED state masks off, so the reader returns to its idle colours', () => {
    for (const p of Object.values(PATTERNS)) expect(p.p2 & 0b1111).toBe(0);
  });

  it('turns off the beep on card detection with P2 = 00h', () => {
    expect([...SILENCE_DETECTION_BEEP]).toEqual([0xff, 0x00, 0x52, 0x00, 0x00]);
  });

  it('reads SW1 = 90h as success', () => {
    expect(isSuccess(Buffer.from([0x90, 0x02]))).toBe(true);
    expect(isSuccess(Buffer.from([0x63, 0x00]))).toBe(false);
  });
});

class FakeReader extends EventEmitter {
  autoProcessing = true;
  sent: number[][] = [];
  constructor(
    public reader: { name: string },
    private readonly failFeedback = false,
  ) {
    super();
  }
  async transmit(data: Buffer) {
    this.sent.push([...data]);
    if (data.equals(GET_UID)) return Buffer.from([0x04, 0xa0, 0, 0, 0, 0, 0x02, 0x90, 0x00]);
    if (this.failFeedback) throw new Error('card removed');
    return Buffer.from([0x90, 0x00]);
  }
}

async function run(
  reader: FakeReader,
  tones: ('ok' | 'error' | undefined)[],
  feedback?: 'auto' | 'none',
) {
  const nfc = new EventEmitter() as EventEmitter & PcscNfc;
  const logs: string[] = [];
  const driver = new PcscDriver({
    createNfc: async () => nfc,
    debounceMs: 0,
    feedback,
    log: (l) => logs.push(l),
  });
  let i = 0;
  await driver.start(async () => tones[i++]);
  nfc.emit('reader', reader);
  for (let n = 0; n < tones.length; n++) reader.emit('card', {});
  await driver.stop();
  return logs;
}

describe('PcscDriver feedback', () => {
  it('silences the detection beep once, then shows each result on an ACR122U', async () => {
    const reader = new FakeReader({ name: 'ACS ACR122U PICC Interface 0' });
    await run(reader, ['ok', 'error']);
    const feedback = reader.sent.filter((c) => c[1] !== 0xca);
    expect(feedback).toEqual([
      [...SILENCE_DETECTION_BEEP],
      [...ledCommand(PATTERNS.ok)],
      [...ledCommand(PATTERNS.error)],
    ]);
  });

  it('sends nothing extra to other readers, or when turned off', async () => {
    const other = new FakeReader({ name: 'Generic USB Reader' });
    await run(other, ['ok']);
    expect(other.sent).toEqual([[...GET_UID]]);
    const off = new FakeReader({ name: 'ACS ACR122U' });
    await run(off, ['ok'], 'none');
    expect(off.sent).toEqual([[...GET_UID]]);
  });

  it('keeps reading when the card is gone before the LED command, and says so once', async () => {
    const reader = new FakeReader({ name: 'ACS ACR122U' }, true);
    const logs = await run(reader, ['ok', 'ok']);
    expect(logs.filter((l) => l.includes('feedback not shown'))).toHaveLength(1);
    expect(reader.sent.filter((c) => c[1] === 0xca)).toHaveLength(2);
  });
});
