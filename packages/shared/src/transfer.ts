import { z } from 'zod';

/** What can be exported to and imported from a spreadsheet (HANDOFF §5, item 10). */
export const TransferEntity = z.enum(['assets', 'stock', 'people']);
export type TransferEntity = z.infer<typeof TransferEntity>;

export const TransferFormat = z.enum(['csv', 'xlsx']);
export type TransferFormat = z.infer<typeof TransferFormat>;

/**
 * Columns, in export order. Rows are matched on the first column (the code), never on a name:
 * an asset by equipment code, a stock item by SKU (or barcode when the SKU is blank), a person
 * by id. A blank key creates a record. Stock has one row per item and location.
 */
export const TRANSFER_COLUMNS = {
  assets: ['code', 'name', 'description', 'type', 'owner', 'serial', 'colour', 'home_bay', 'tags'],
  stock: [
    'sku',
    'barcode',
    'name',
    'description',
    'unit',
    'owner',
    'reorder_level',
    'max_qty',
    'colour',
    'location',
    'qty',
  ],
  people: ['id', 'name', 'job_title', 'home_business', 'active', 'cards'],
} as const satisfies Record<TransferEntity, readonly string[]>;

/** Separator for lists inside one cell (tag and card UIDs). */
export const LIST_SEPARATOR = ';';

export const ImportRequest = z.object({
  format: TransferFormat,
  /** The file, base64-encoded. */
  content: z.string().min(1).max(14_000_000),
  /** false: a dry run that only reports what would change. true: apply it, all or nothing. */
  commit: z.boolean().default(false),
});
export type ImportRequest = z.infer<typeof ImportRequest>;

export const ImportAction = z.enum(['create', 'update', 'unchanged', 'error']);
export type ImportAction = z.infer<typeof ImportAction>;

export const ImportRowResult = z.object({
  /** Spreadsheet row number, counting the header as row 1. */
  line: z.number().int(),
  key: z.string(),
  action: ImportAction,
  changes: z.array(z.object({ field: z.string(), from: z.string(), to: z.string() })),
  errors: z.array(z.string()),
});
export type ImportRowResult = z.infer<typeof ImportRowResult>;

export const ImportResult = z.object({
  entity: TransferEntity,
  committed: z.boolean(),
  summary: z.object({
    create: z.number().int(),
    update: z.number().int(),
    unchanged: z.number().int(),
    error: z.number().int(),
  }),
  /** File-level problems, such as unknown columns that will be ignored. */
  warnings: z.array(z.string()),
  rows: z.array(ImportRowResult),
});
export type ImportResult = z.infer<typeof ImportResult>;
