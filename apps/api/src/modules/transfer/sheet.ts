import type { TransferFormat } from '@fyp/shared';
import ExcelJS from 'exceljs';
import { HttpError } from '../../plugins/errors';
import { parseCsv, toCsv } from './csv';

const MAX_ROWS = 5000;

/** A cell from exceljs as plain text: rich text, formulas and hyperlinks reduced to what shows. */
function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  if ('richText' in value) return value.richText.map((r) => r.text).join('');
  if ('text' in value) return String(value.text);
  if ('result' in value)
    return value.result === undefined ? '' : cellText(value.result as ExcelJS.CellValue);
  if ('error' in value) return '';
  return String(value);
}

/** Reads the first sheet of a file into rows of trimmed text, dropping blank rows. */
export async function readTable(format: TransferFormat, file: Buffer): Promise<string[][]> {
  let rows: string[][];
  try {
    if (format === 'csv') {
      rows = parseCsv(file.toString('utf8'));
    } else {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(file as unknown as ArrayBuffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) throw new Error('The workbook has no sheets.');
      rows = [];
      sheet.eachRow({ includeEmpty: true }, (row, n) => {
        const values = Array.isArray(row.values) ? row.values.slice(1) : [];
        rows[n - 1] = values.map((v) => cellText(v as ExcelJS.CellValue));
      });
      rows = Array.from(rows, (r) => r ?? []);
    }
  } catch (err) {
    throw new HttpError(
      422,
      'BAD_FILE',
      `That file could not be read as ${format.toUpperCase()}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  rows = rows.map((r) => r.map((c) => c.trim()));
  while (rows.length && rows.at(-1)!.every((c) => c === '')) rows.pop();
  if (rows.length - 1 > MAX_ROWS) {
    throw new HttpError(422, 'TOO_MANY_ROWS', `Import at most ${MAX_ROWS} rows at a time.`);
  }
  return rows;
}

/** Writes a header and rows. In XLSX, `numeric` columns are real numbers so sums work. */
export async function writeTable(
  format: TransferFormat,
  header: readonly string[],
  rows: string[][],
  numeric: readonly string[] = [],
): Promise<Buffer> {
  if (format === 'csv') return Buffer.from(toCsv([header, ...rows]), 'utf8');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.columns = header.map((h) => ({ header: h, key: h, width: Math.max(12, h.length + 2) }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const numericAt = new Set(numeric.map((c) => header.indexOf(c)));
  for (const r of rows) {
    sheet.addRow(r.map((v, i) => (numericAt.has(i) && v !== '' ? Number(v) : v)));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
