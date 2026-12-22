import { HttpScanClient } from './api-client';
import { argOverrides, loadConfig } from './config';
import { PcscDriver, loadNfcPcsc } from './drivers/pcsc';
import { SimulatorDriver } from './drivers/simulator';
import type { ReaderDriver } from './drivers/types';
import { describeScan, feedbackTone } from './feedback';
import { ReaderSession } from './session';

const config = loadConfig({ ...process.env, ...argOverrides(process.argv.slice(2)) });
const print = (line: string) => console.log(line);
const enrol = config.READER_MODE === 'enrol';

const session = enrol
  ? null
  : new ReaderSession(
      new HttpScanClient(config.API_URL, config.READER_API_KEY!),
      config.READER_SESSION_SECONDS * 1000,
    );

const driver: ReaderDriver =
  config.READER_DRIVER === 'pcsc'
    ? new PcscDriver({
        createNfc: loadNfcPcsc,
        debounceMs: config.READER_DEBOUNCE_MS,
        feedback: config.READER_FEEDBACK,
        log: print,
      })
    : new SimulatorDriver(
        {
          end: () => session?.end(),
          status: () => {
            const s = session?.current;
            if (!s) return 'No card session. Tap a staff card first.';
            return `Session: ${s.personName}, ${Math.ceil((s.expiresAt - Date.now()) / 1000)} s left.`;
          },
          print,
        },
        process.stdin,
        () => process.exit(0),
      );

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void driver.stop().then(() => process.exit(0)));
}

if (enrol) {
  print(`Reader agent (${driver.name}), enrol mode: each UID is printed, nothing is sent.`);
  print('Attach a UID to an asset on its page, or to a person in Admin → People & cards.');
} else {
  print(`Reader agent (${driver.name}) → ${config.API_URL}`);
}

try {
  await driver.start(async (uid) => {
    if (!session) {
      print(`UID ${uid}`);
      return 'info'; // a blink confirms the read while enrolling
    }
    try {
      const response = await session.scan(uid);
      print(describeScan(response));
      return feedbackTone(response);
    } catch (err) {
      print(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
      return 'error';
    }
  });
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
