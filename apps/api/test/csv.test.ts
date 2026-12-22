import { describe, expect, it } from 'vitest';
import { parseCsv, toCsv } from '../src/modules/transfer/csv';

describe('CSV', () => {
  it('reads quotes, doubled quotes, commas, line breaks, CRLF and a BOM', () => {
    const text = '\ufeffcode,name\r\n"A,1","Say ""hi""\nthere"\r\nB2,plain\n';
    expect(parseCsv(text)).toEqual([
      ['code', 'name'],
      ['A,1', 'Say "hi"\nthere'],
      ['B2', 'plain'],
    ]);
  });

  it('keeps a last line without a newline and blank cells', () => {
    expect(parseCsv('a,,c\n1,2,')).toEqual([
      ['a', '', 'c'],
      ['1', '2', ''],
    ]);
  });

  it('round-trips any text, defusing cells a spreadsheet would run as formulas', () => {
    const rows = [['=SUM(A1)', '-5 drums', '@home', 'Ishara, "store"', 'Line\nbreak', 'ශ්‍රී']];
    const text = toCsv(rows);
    expect(text).toContain("'=SUM(A1)");
    expect(parseCsv(text)).toEqual(rows);
  });

  it('rejects an unclosed quote', () => {
    expect(() => parseCsv('a,"b\n')).toThrow(/never closed/);
  });
});
