import * as shared from '@fyp/shared';
import { describe, expect, it } from 'vitest';
import * as db from '../src/generated/prisma/enums';

// The database enums and the shared zod enums must never drift apart.
describe('Prisma enums match @fyp/shared', () => {
  const pairs = [
    ['AssetStatus', db.AssetStatus, shared.AssetStatus],
    ['CustodyEventType', db.CustodyEventType, shared.CustodyEventType],
    ['EventSource', db.EventSource, shared.EventSource],
    ['SiteType', db.SiteType, shared.SiteType],
    ['AlertType', db.AlertType, shared.AlertType],
    ['AlertSeverity', db.AlertSeverity, shared.AlertSeverity],
    ['AlertStatus', db.AlertStatus, shared.AlertStatus],
    ['KitState', db.KitState, shared.KitState],
  ] as const;

  it.each(pairs)('%s', (_name, prismaEnum, zodEnum) => {
    expect(Object.values(prismaEnum).sort()).toEqual([...zodEnum.options].sort());
  });
});
