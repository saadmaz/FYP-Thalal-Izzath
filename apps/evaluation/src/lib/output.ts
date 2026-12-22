import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Results live in the repo, beside the method that produced them (HANDOFF §11). */
export const RESULTS_DIR = fileURLToPath(
  new URL('../../../../docs/evaluation/results/', import.meta.url),
);
export const DATA_DIR = fileURLToPath(
  new URL('../../../../docs/evaluation/data/', import.meta.url),
);

const quote = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function writeCsv(name: string, header: readonly string[], rows: readonly unknown[][]) {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const text = [header, ...rows].map((r) => r.map(quote).join(',')).join('\n') + '\n';
  writeFileSync(RESULTS_DIR + name, text);
}

export function writeJson(name: string, value: unknown) {
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(RESULTS_DIR + name, JSON.stringify(value, null, 2) + '\n');
}

/** Parses `--name value` and `--flag` arguments. */
export function args(argv = process.argv.slice(2)): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[a.slice(2)] = next;
      i++;
    } else out[a.slice(2)] = 'true';
  }
  return out;
}
