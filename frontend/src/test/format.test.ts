import { describe, expect, it } from 'vitest';
import { showDate, showSize } from '../lib/requests';
import { fromIndiaInput, toIndiaInput } from '../lib/samples';
import { duration } from '../lib/testjobs';
import { limitText, Parameter } from '../lib/testmaster';

describe('date and size display', () => {
  it('shows YYYY-MM-DD as DD-MM-YYYY without time-zone shifts', () => {
    expect(showDate('2026-12-04')).toBe('04-12-2026');
  });

  it('shows sizes in KB (at least 1) or MB', () => {
    expect(showSize(10)).toBe('1 KB');
    expect(showSize(200 * 1024)).toBe('200 KB');
    expect(showSize(3.5 * 1024 * 1024)).toBe('3.5 MB');
  });

  it('converts India time for datetime inputs both ways', () => {
    expect(toIndiaInput('2026-12-04T00:00:00Z')).toBe('2026-12-04T05:30');
    const back = fromIndiaInput('2026-12-04T05:30');
    expect(new Date(back).toISOString()).toBe('2026-12-04T00:00:00.000Z');
  });
});

describe('duration', () => {
  it('formats seconds as hours:minutes', () => {
    expect(duration(0)).toBe('0:00');
    expect(duration(65 * 60)).toBe('1:05');
    expect(duration(26 * 3600 + 59)).toBe('26:00');
  });
});

describe('limitText', () => {
  const p = (min: number | null, max: number | null, unit: string | null = 'Ω'): Parameter => ({
    key: 'k', name: 'n', clauseNo: null, specification: null, condition: null, kind: 'NUMBER' as Parameter['kind'],
    scope: 'SAMPLE' as Parameter['scope'], unit, decimals: null, min, max, nominal: null, formula: null, required: true,
  });

  it('describes ranges, single limits and no limit', () => {
    expect(limitText(p(1, 5))).toBe('1 – 5 Ω');
    expect(limitText(p(1, null))).toBe('≥ 1 Ω');
    expect(limitText(p(null, 5, null))).toBe('≤ 5');
    expect(limitText(p(null, null))).toBe('—');
  });

  it('treats 0 as a real limit', () => {
    expect(limitText(p(0, null, null))).toBe('≥ 0');
  });
});
