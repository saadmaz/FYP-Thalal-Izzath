import { HttpError } from '../../plugins/errors';

export interface SheetRecord {
  /** Spreadsheet row number (the header is row 1). */
  line: number;
  values: Record<string, string>;
}

const normaliseHeader = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/**
 * Maps the header row onto the known columns (any case; spaces or underscores). The key column
 * must be present. Other missing columns read as blank; unknown ones are reported and ignored.
 */
export function toRecords(rows: string[][], columns: readonly string[]) {
  const [header = [], ...body] = rows;
  const names = header.map(normaliseHeader);
  const key = columns[0]!;
  if (!names.includes(key)) {
    throw new HttpError(
      422,
      'MISSING_COLUMN',
      `The first row must be a header with a "${key}" column. Expected: ${columns.join(', ')}.`,
    );
  }
  const known = new Set(columns);
  const warnings = names
    .filter((n) => n !== '' && !known.has(n))
    .map((n) => `Column "${n}" is not used and was ignored.`);
  const present = new Set(names.filter((n) => known.has(n)));
  const missing = columns.filter((c) => !present.has(c));
  if (missing.length) warnings.push(`Missing columns, left unchanged: ${missing.join(', ')}.`);

  const records: SheetRecord[] = [];
  body.forEach((cells, i) => {
    if (cells.every((c) => c === '')) return;
    const values: Record<string, string> = {};
    names.forEach((n, j) => {
      if (known.has(n)) values[n] = cells[j] ?? '';
    });
    records.push({ line: i + 2, values });
  });
  return { records, present, warnings };
}
