import { describe, expect, it } from 'vitest';
import { argOverrides, loadConfig } from '../src/config';

describe('reader-agent config', () => {
  it('switches to the USB reader and enrol mode from the command line', () => {
    const config = loadConfig({ ...argOverrides(['--usb', '--enrol']) });
    expect(config.READER_DRIVER).toBe('pcsc');
    expect(config.READER_MODE).toBe('enrol');
  });

  it('needs a reader key only when it sends taps', () => {
    expect(() => loadConfig({})).toThrow(/READER_API_KEY/);
    expect(() => loadConfig({ READER_MODE: 'enrol' })).not.toThrow();
  });
});
