import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import {
  Debouncer,
  GET_UID,
  PcscDriver,
  parseUidResponse,
  type PcscNfc,
} from '../src/drivers/pcsc';

class FakeReader extends EventEmitter {
  reader = { name: 'ACS ACR122U PICC Interface' };
  autoProcessing = true;
  sent: Buffer[] = [];
  constructor(private readonly responses: Buffer[]) {
    super();
  }
  async transmit(data: Buffer) {
    this.sent.push(data);
    return this.responses.shift() ?? Buffer.from([0x63, 0x00]);
  }
}

const ok = (hex: string) => Buffer.concat([Buffer.from(hex, 'hex'), Buffer.from([0x90, 0x00])]);
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('parseUidResponse', () => {
  it('returns the UID in upper-case hex', () => {
    expect(parseUidResponse(ok('04a23b1c5d8000'))).toBe('04A23B1C5D8000');
  });
  it('rejects a failed read', () => {
    expect(() => parseUidResponse(Buffer.from([0x63, 0x00]))).toThrow(/could not read/);
  });
});

describe('Debouncer', () => {
  it('drops the same UID inside the window but not a different one or a later one', () => {
    let now = 0;
    const d = new Debouncer(1500, () => now);
    expect(d.accept('A')).toBe(true);
    now = 500;
    expect(d.accept('A')).toBe(false);
    expect(d.accept('B')).toBe(true);
    now = 3000;
    expect(d.accept('B')).toBe(true);
  });
});

describe('PcscDriver', () => {
  it('reads each tap with Get Data and hands the UIDs on in order', async () => {
    const reader = new FakeReader([ok('04c00000000003'), ok('04a00000000002')]);
    const nfc = new EventEmitter() as EventEmitter & PcscNfc;
    const logs: string[] = [];
    const scans: string[] = [];
    const driver = new PcscDriver({
      createNfc: async () => nfc,
      debounceMs: 1500,
      feedback: 'none',
      log: (l) => logs.push(l),
    });
    await driver.start(async (uid) => {
      await tick();
      scans.push(uid);
    });
    nfc.emit('reader', reader);
    reader.emit('card', {});
    reader.emit('card', {});
    await driver.stop();
    expect(reader.autoProcessing).toBe(false);
    expect(reader.sent[0]).toEqual(GET_UID);
    expect(scans).toEqual(['04C00000000003', '04A00000000002']);
    expect(logs[0]).toContain('connected');
  });

  it('logs a failed read and carries on', async () => {
    const reader = new FakeReader([Buffer.from([0x63, 0x00]), ok('04a00000000002')]);
    const nfc = new EventEmitter() as EventEmitter & PcscNfc;
    const logs: string[] = [];
    const scans: string[] = [];
    const driver = new PcscDriver({
      createNfc: async () => nfc,
      debounceMs: 0,
      feedback: 'none',
      log: (l) => logs.push(l),
    });
    await driver.start(async (uid) => void scans.push(uid));
    nfc.emit('reader', reader);
    reader.emit('card', {});
    reader.emit('card', {});
    await driver.stop();
    expect(scans).toEqual(['04A00000000002']);
    expect(logs.some((l) => l.includes('Tap again'))).toBe(true);
  });
});
