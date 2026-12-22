import { describe, expect, it } from 'vitest';
import { ACTION_PERMISSION, CardUid, Permission, ROLE_PERMISSIONS, can } from './auth';
import { ALLOWED_FROM } from './custody/state-machine';

describe('role permissions', () => {
  it('gives admin to the owner only', () => {
    expect(can('OWNER', 'admin')).toBe(true);
    for (const role of ['MANAGER', 'LEAD', 'STAFF', 'MAINTAINER'] as const) {
      expect(can(role, 'admin')).toBe(false);
    }
  });

  it('lets staff report faults and nothing else', () => {
    expect(ROLE_PERMISSIONS.STAFF).toEqual(['custody.fault']);
  });

  it('maps every custody action to a real permission', () => {
    for (const action of Object.keys(ALLOWED_FROM)) {
      expect(Permission.options).toContain(
        ACTION_PERMISSION[action as keyof typeof ACTION_PERMISSION],
      );
    }
  });
});

describe('CardUid', () => {
  it('normalises separators and case', () => {
    expect(CardUid.parse('04:a0:de:ad:be:ef')).toBe('04A0DEADBEEF');
    expect(CardUid.safeParse('xyz').success).toBe(false);
  });
});
