import { describe, expect, it } from 'vitest';
import { en, Key, mr } from '../i18n/translations';

const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort();

describe('translations', () => {
  const keys = Object.keys(en) as Key[];

  it('has no empty English or Marathi text', () => {
    expect(keys.filter((k) => !en[k].trim())).toEqual([]);
    expect(keys.filter((k) => !mr[k]?.trim())).toEqual([]);
  });

  it('has no Marathi keys that English does not have', () => {
    expect(Object.keys(mr).filter((k) => !(k in en))).toEqual([]);
  });

  it('uses the same {placeholders} in both languages', () => {
    const wrong = keys.filter((k) => placeholders(en[k]).join() !== placeholders(mr[k]).join());
    expect(wrong).toEqual([]);
  });
});
