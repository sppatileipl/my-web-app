import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import '../src/lib/zod-messages';
import { createDepartmentSchema } from '../src/modules/departments/departments.validation';

const messages = (schema: z.ZodType, data: unknown) => {
  const r = schema.safeParse(data);
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.') || '(root)', i.message]));
};

test('built-in messages keep the plain wording users know', () => {
  const s = z.object({
    name: z.string().min(2).max(10), qty: z.number().int().positive().max(100),
    kind: z.enum(['NORMAL', 'URGENT']), email: z.string().email(), when: z.string().date(),
    list: z.array(z.string()).min(1), lit: z.literal('X'),
  }).strict();
  assert.deepEqual(messages(s, {}), {
    name: 'Required', qty: 'Required', kind: 'Required', email: 'Required', when: 'Required', list: 'Required',
    lit: 'Invalid literal value, expected "X"',
  });
  assert.deepEqual(messages(s, { name: 'a', qty: 1.5, kind: 'LOW', email: 'x', when: '2026-13-40', list: [], lit: 'X', extra: 1 }), {
    name: 'String must contain at least 2 character(s)',
    qty: 'Expected integer, received float',
    kind: "Invalid enum value. Expected 'NORMAL' | 'URGENT', received 'LOW'",
    email: 'Invalid email',
    when: 'Invalid date',
    list: 'Array must contain at least 1 element(s)',
    '(root)': "Unrecognized key(s) in object: 'extra'",
  });
  assert.deepEqual(messages(s, { name: 'abcdefghijkl', qty: 0, kind: 'NORMAL', email: 'a@b.co', when: '2026-01-01', list: ['a'], lit: 'X' }), {
    name: 'String must contain at most 10 character(s)',
    qty: 'Number must be greater than 0',
  });
  assert.deepEqual(messages(z.object({ n: z.number().max(5) }), { n: 'a' }), { n: 'Expected number, received string' });
});

test('messages written in a rule still win', () => {
  assert.deepEqual(messages(createDepartmentSchema, { code: '!', name: 'a' }), {
    code: 'Use 2-20 letters, numbers, - or _',
    name: 'Name is required',
  });
});
