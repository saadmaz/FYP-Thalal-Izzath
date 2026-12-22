import { cardUid, tagUid } from '@fyp/db/seed-data';
import { describe, expect, it } from 'vitest';
import { parseCommand } from '../src/drivers/simulator';

describe('parseCommand', () => {
  it('resolves seeded aliases', () => {
    expect(parseCommand('card van1')).toEqual({ kind: 'scan', uid: cardUid(3) });
    expect(parseCommand('tag hre001')).toEqual({ kind: 'scan', uid: tagUid(1) });
  });

  it('accepts raw hex uids and normalises case', () => {
    expect(parseCommand('  04a0deadbeef ')).toEqual({ kind: 'scan', uid: '04A0DEADBEEF' });
  });

  it('handles control commands, comments and blanks', () => {
    expect(parseCommand('wait 250')).toEqual({ kind: 'wait', ms: 250 });
    expect(parseCommand('END').kind).toBe('end');
    expect(parseCommand('# scenario: morning')).toEqual({ kind: 'noop' });
    expect(parseCommand('')).toEqual({ kind: 'noop' });
  });

  it('reports bad input', () => {
    expect(parseCommand('card nobody').kind).toBe('error');
    expect(parseCommand('wait soon').kind).toBe('error');
    expect(parseCommand('hello').kind).toBe('error');
  });
});
