import { describe, expect, it } from 'vitest';
import { toCsv } from '../lib/csv';

describe('toCsv', () => {
  it('quotes every cell and doubles embedded quotes', () => {
    expect(toCsv([['a', 'say "hi"', 3]])).toBe('"a","say ""hi""","3"');
  });

  it('writes empty cells for null and undefined and joins rows with CRLF', () => {
    expect(toCsv([[null, undefined], ['x', 'y']])).toBe('"",""\r\n"x","y"');
  });

  it('neutralises spreadsheet formulas', () => {
    for (const bad of ['=SUM(A1)', '+1', '-2', '@cmd', '\tx', '\rx']) {
      expect(toCsv([[bad]])).toBe(`"'${bad}"`);
    }
  });

  it('keeps commas and new lines inside one quoted cell', () => {
    expect(toCsv([['a,b\nc']])).toBe('"a,b\nc"');
  });
});
