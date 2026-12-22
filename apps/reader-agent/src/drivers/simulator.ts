import { createInterface, type Interface } from 'node:readline';
import { CARD_ALIASES, TAG_ALIASES } from './aliases';
import type { ReaderDriver } from './types';

export type SimulatorCommand =
  | { kind: 'scan'; uid: string }
  | { kind: 'end' | 'status' | 'help' | 'quit' | 'noop' }
  | { kind: 'wait'; ms: number }
  | { kind: 'error'; message: string };

const UID = /^[0-9A-F]{8,20}$/i;

/** Parses one simulator line. Exported for tests. */
export function parseCommand(line: string): SimulatorCommand {
  const [verb = '', arg = ''] = line.trim().split(/\s+/);
  switch (verb.toLowerCase()) {
    case '':
      return { kind: 'noop' };
    case 'card': {
      const uid = CARD_ALIASES.get(arg.toLowerCase());
      return uid
        ? { kind: 'scan', uid }
        : {
            kind: 'error',
            message: `Unknown card "${arg}". Try: ${[...CARD_ALIASES.keys()].join(', ')}`,
          };
    }
    case 'tag': {
      const uid = TAG_ALIASES.get(arg.toUpperCase().replace(/^STTPS/, ''));
      return uid
        ? { kind: 'scan', uid }
        : {
            kind: 'error',
            message: `Unknown tag "${arg}". Try: ${[...TAG_ALIASES.keys()].join(', ')}`,
          };
    }
    case 'wait': {
      const ms = Number(arg);
      return Number.isFinite(ms) && ms >= 0
        ? { kind: 'wait', ms }
        : { kind: 'error', message: 'Usage: wait <ms>' };
    }
    case 'end':
    case 'status':
    case 'help':
    case 'quit':
      return { kind: verb.toLowerCase() as 'end' | 'status' | 'help' | 'quit' };
    default:
      if (verb.startsWith('#')) return { kind: 'noop' };
      return UID.test(verb)
        ? { kind: 'scan', uid: verb.toUpperCase() }
        : { kind: 'error', message: `Unknown command "${verb}". Type help.` };
  }
}

export const SIMULATOR_HELP = `Simulator commands:
  card <person>   tap a seeded staff card (${[...CARD_ALIASES.keys()].join(', ')})
  tag <code>      tap a seeded asset tag (${[...TAG_ALIASES.keys()].join(', ')})
  <uid>           tap any raw UID in hex
  end             end the current card session
  status          show the current session
  wait <ms>       pause (for piped scripts)
  quit            exit
Lines starting with # are ignored, so a scenario file can be piped in.`;

export interface SimulatorHooks {
  end(): void;
  status(): string;
  print(line: string): void;
}

/** A fake reader driven by typed or piped commands, for development and repeatable evaluation runs. */
export class SimulatorDriver implements ReaderDriver {
  readonly name = 'simulator';
  private rl: Interface | null = null;

  constructor(
    private readonly hooks: SimulatorHooks,
    private readonly input: NodeJS.ReadableStream = process.stdin,
    private readonly onQuit: () => void = () => undefined,
  ) {}

  async start(onScan: (uid: string) => Promise<void>): Promise<void> {
    const interactive = this.input === process.stdin && process.stdin.isTTY;
    this.rl = createInterface({ input: this.input, terminal: interactive });
    if (interactive) this.hooks.print(SIMULATOR_HELP);
    // Lines are handled one at a time, in order, so a piped scenario replays deterministically.
    for await (const line of this.rl) {
      const command = parseCommand(line);
      switch (command.kind) {
        case 'scan':
          await onScan(command.uid);
          break;
        case 'wait':
          await new Promise((r) => setTimeout(r, command.ms));
          break;
        case 'end':
          this.hooks.end();
          this.hooks.print('Session ended.');
          break;
        case 'status':
          this.hooks.print(this.hooks.status());
          break;
        case 'help':
          this.hooks.print(SIMULATOR_HELP);
          break;
        case 'error':
          this.hooks.print(command.message);
          break;
        case 'quit':
          this.rl.close();
          break;
        case 'noop':
          break;
      }
    }
    this.onQuit();
  }

  async stop(): Promise<void> {
    this.rl?.close();
  }
}
