import type { ScanResponse } from '@fyp/shared';

const colour = {
  ok: '\x1b[32m',
  warn: '\x1b[33m',
  bad: '\x1b[31m',
  dim: '\x1b[2m',
  reset: '\x1b[0m',
};

type Tone = keyof Omit<typeof colour, 'reset'>;

function toneOf(response: ScanResponse): Tone {
  if (response.kind === 'CARD') return 'ok';
  if (response.kind === 'UNKNOWN') return 'bad';
  switch (response.outcome) {
    case 'CHECKED_OUT':
    case 'CHECKED_IN':
    case 'TRANSFERRED':
      return 'ok';
    case 'INFO':
      return 'dim';
    default:
      return 'bad';
  }
}

/** Console stand-in for a reader's beep and LED. */
export function describeScan(response: ScanResponse, useColour = process.stdout.isTTY): string {
  const label = response.kind === 'TAG' ? response.outcome : response.kind;
  const line = `[${label}] ${response.message}${response.kind === 'TAG' && response.replayed ? ' (already recorded)' : ''}`;
  if (!useColour) return line;
  return `${colour[toneOf(response)]}${line}${colour.reset}`;
}
