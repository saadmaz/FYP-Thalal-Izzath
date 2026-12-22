import {
  ApiError,
  ImportRequest,
  ImportResult,
  TRANSFER_COLUMNS,
  TransferEntity,
  TransferFormat,
  type ImportRowResult,
} from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { currentUser, requirePermission } from '../../plugins/session';
import { assetTransfer } from './assets.transfer';
import { peopleTransfer } from './people.transfer';
import type { EntityTransfer } from './plan';
import { readTable, writeTable } from './sheet';
import { stockTransfer } from './stock.transfer';
import { toRecords } from './table';

const TRANSFERS: Record<TransferEntity, EntityTransfer> = {
  assets: assetTransfer,
  stock: stockTransfer,
  people: peopleTransfer,
};

const CONTENT_TYPE: Record<TransferFormat, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const Params = z.object({ entity: TransferEntity });

function summarise(rows: ImportRowResult[]) {
  const summary = { create: 0, update: 0, unchanged: 0, error: 0 };
  for (const r of rows) summary[r.action]++;
  return summary;
}

/**
 * Spreadsheet export and import (HANDOFF §8). Import is two steps with the same file: a dry
 * run that lists every change and error, then a commit that re-checks and applies it in one
 * transaction, all or nothing. Changes are logged like any other (source IMPORT).
 */
export const transferRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/export/:entity',
    {
      schema: {
        tags: ['import-export'],
        summary: 'Download assets, stock or people as CSV or XLSX, ready to edit and re-import',
        params: Params,
        querystring: z.object({ format: TransferFormat.default('csv') }),
      },
    },
    async (request, reply) => {
      const { orgId } = currentUser(request);
      const { entity } = request.params;
      const { format } = request.query;
      const transfer = TRANSFERS[entity];
      const rows = await transfer.exportRows(app.db, orgId);
      const file = await writeTable(format, TRANSFER_COLUMNS[entity], rows, transfer.numeric);
      const date = new Date().toISOString().slice(0, 10);
      return reply
        .header('content-type', CONTENT_TYPE[format])
        .header('content-disposition', `attachment; filename="${entity}-${date}.${format}"`)
        .send(file);
    },
  );

  app.post(
    '/v1/import/:entity',
    {
      bodyLimit: 20 * 1024 * 1024,
      schema: {
        tags: ['import-export'],
        summary: 'Dry-run or commit a CSV/XLSX import; rows match on code, never on name',
        params: Params,
        body: ImportRequest,
        response: { 200: ImportResult, 403: ApiError, 422: ApiError },
      },
    },
    async (request) => {
      const { entity } = request.params;
      // People are managed in Admin, so importing them needs the same right.
      const user = requirePermission(request, entity === 'people' ? 'admin' : 'data.import');
      const { format, content, commit } = request.body;
      const table = await readTable(format, Buffer.from(content, 'base64'));
      const { records, present, warnings } = toRecords(table, TRANSFER_COLUMNS[entity]);
      const transfer = TRANSFERS[entity];

      if (!commit) {
        const plan = await transfer.plan(app.db, user.orgId, records, present);
        return {
          entity,
          committed: false,
          summary: summarise(plan.rows),
          warnings,
          rows: plan.rows,
        };
      }
      // Planned again inside the transaction, so it applies to the data as it is now.
      return app.db.$transaction(
        async (tx) => {
          const plan = await transfer.plan(tx, user.orgId, records, present);
          const summary = summarise(plan.rows);
          const ok = summary.error === 0;
          if (ok) await plan.apply(tx, { orgId: user.orgId, actorUserId: user.id });
          return { entity, committed: ok, summary, warnings, rows: plan.rows };
        },
        { timeout: 60_000, maxWait: 10_000 },
      );
    },
  );
};
