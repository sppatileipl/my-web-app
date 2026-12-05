/**
 * Wording of zod's built-in validation messages, which users see beside form fields and in CSV import
 * results. zod 4 reworded them ("Invalid input: expected string, received undefined"); these keep the
 * plainer wording users had before ("Required"). Messages written in a rule, such as
 * 'Name is required', always win over these. Imported once at start-up (app.ts) and by the tests.
 */
import { z } from 'zod';

const received = (input: unknown) => {
  if (input === null) return 'null';
  if (Array.isArray(input)) return 'array';
  if (typeof input === 'number') return Number.isNaN(input) ? 'nan' : Number.isInteger(input) ? 'number' : 'float';
  return typeof input;
};
const quoted = (v: unknown) => (typeof v === 'string' ? `'${v}'` : String(v));

export function builtInMessage(issue: z.core.$ZodRawIssue): string | undefined {
  const input = issue.input;
  switch (issue.code) {
    case 'invalid_type':
      if (input === undefined) return 'Required';
      if (issue.expected === 'int') return `Expected integer, received ${received(input)}`;
      return `Expected ${issue.expected}, received ${received(input)}`;
    case 'invalid_value': {
      const values = issue.values;
      if (input === undefined) return values.length === 1 ? `Invalid literal value, expected ${JSON.stringify(values[0])}` : 'Required';
      if (values.length === 1) return `Invalid literal value, expected ${JSON.stringify(values[0])}`;
      const list = values.map(quoted).join(' | ');
      return typeof input === 'string'
        ? `Invalid enum value. Expected ${list}, received '${input}'`
        : `Expected ${list}, received ${received(input)}`;
    }
    case 'too_small':
    case 'too_big': {
      const small = issue.code === 'too_small';
      const limit = String(small ? issue.minimum : issue.maximum);
      const exact = 'exact' in issue && issue.exact;
      if (issue.origin === 'string') {
        return `String must contain ${exact ? 'exactly' : small ? 'at least' : 'at most'} ${limit} character(s)`;
      }
      if (issue.origin === 'array' || issue.origin === 'set') {
        return `Array must contain ${exact ? 'exactly' : small ? 'at least' : 'at most'} ${limit} element(s)`;
      }
      if (issue.origin === 'number' || issue.origin === 'bigint' || issue.origin === 'int') {
        const inclusive = issue.inclusive !== false;
        return `Number must be ${small ? 'greater' : 'less'} than ${inclusive ? 'or equal to ' : ''}${limit}`;
      }
      if (issue.origin === 'date') return `Date must be ${small ? 'on or after' : 'on or before'} ${limit}`;
      return undefined;
    }
    case 'invalid_format': {
      if (issue.format === 'regex') return 'Invalid';
      if (issue.format === 'email') return 'Invalid email';
      if (issue.format === 'url') return 'Invalid url';
      if (issue.format === 'date') return 'Invalid date';
      if (issue.format === 'datetime') return 'Invalid datetime';
      return `Invalid ${issue.format}`;
    }
    case 'not_multiple_of':
      return `Number must be a multiple of ${String(issue.divisor)}`;
    case 'unrecognized_keys':
      return `Unrecognized key(s) in object: ${issue.keys.map((k) => `'${k}'`).join(', ')}`;
    default:
      // Custom rules (refine, superRefine) carry their own messages.
      return undefined;
  }
}

z.config({ customError: builtInMessage });
