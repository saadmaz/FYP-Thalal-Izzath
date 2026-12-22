import { HttpScanClient } from './api-client';
import { loadConfig } from './config';
import { SimulatorDriver } from './drivers/simulator';
import { describeScan } from './feedback';
import { ReaderSession } from './session';

const config = loadConfig();
const session = new ReaderSession(
  new HttpScanClient(config.API_URL, config.READER_API_KEY),
  config.READER_SESSION_SECONDS * 1000,
);

const print = (line: string) => console.log(line);

const driver = new SimulatorDriver(
  {
    end: () => session.end(),
    status: () => {
      const s = session.current;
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

print(`Reader agent (${driver.name}) → ${config.API_URL}`);
await driver.start(async (uid) => {
  try {
    print(describeScan(await session.scan(uid)));
  } catch (err) {
    print(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
  }
});
