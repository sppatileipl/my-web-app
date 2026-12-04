/** Pure CSV reading, row checks and planning for the test standard import. No database access. */
import { decodeCsv, ImportFileError, parseCsv } from '../equipment/import.rules';
import { STANDARD_BODIES, standardSchema } from './testmaster.validation';

export { ImportFileError };
export const MAX_STANDARD_ROWS = 2000;

type Body = (typeof STANDARD_BODIES)[number];
type Field = 'code' | 'body' | 'title' | 'edition' | 'customerCode' | 'status';
/** Accepted column headings, after lower-casing and replacing spaces and punctuation with "_". */
const HEADINGS: Record<string, Field> = {
  standard_number: 'code', standard_no: 'code', standard: 'code', reference_standard: 'code', code: 'code',
  body: 'body', standard_body: 'body', title: 'title', name: 'title', edition: 'edition',
  customer_code: 'customerCode', status: 'status',
};
const IGNORED = ['sr_no', 'srno', 's_no', 'remark', 'remarks', ''];
/** The column name shown beside a problem. */
const COLUMN: Record<Field, string> = {
  code: 'standard_number', body: 'body', title: 'title', edition: 'edition', customerCode: 'customer_code', status: 'status',
};

const heading = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const clean = (v: string) => v.trim().replace(/\s+/g, ' ');
/** Two numbers that differ only in capitals or spacing are the same standard. */
export const standardKey = (code: string) => clean(code).toUpperCase();

/** The issuing body as written at the start of the number, for example "IEC" in "IEC-60320". */
export function bodyFromNumber(code: string): Body {
  const found = /^(IS|IEC|ISO|ASTM|UL)(?![A-Za-z])/i.exec(code.trim());
  return found ? (found[1].toUpperCase() as Body) : 'OTHER';
}

export interface StandardRow {
  /** Line numbers as a spreadsheet shows them: the header is row 1. */
  rowNumbers: number[];
  code: string;
  /** Empty values were not given in the file. */
  body: Body | '';
  title: string;
  edition: string;
  customerCode: string;
  status: '' | 'ACTIVE' | 'INACTIVE';
  errors: { column: string; message: string }[];
}

const addError = (row: StandardRow, column: string, message: string) => {
  if (!row.errors.some((e) => e.column === column)) row.errors.push({ column, message });
};

export function readStandards(bytes: Uint8Array): StandardRow[] {
  const table = parseCsv(decodeCsv(bytes));
  const header = (table[0] ?? []).map(heading);
  const columns = new Map<Field, number>();
  const unknown: string[] = [];
  header.forEach((h, i) => {
    const field = Object.prototype.hasOwnProperty.call(HEADINGS, h) ? HEADINGS[h] : undefined;
    if (!field) {
      if (!IGNORED.includes(h)) unknown.push(table[0][i].trim());
    } else if (columns.has(field)) {
      throw new ImportFileError(`Two columns give the ${COLUMN[field]}. Keep only one of them.`);
    } else columns.set(field, i);
  });
  if (!columns.has('code')) throw new ImportFileError('The first row must have a "standard_number" column');
  if (unknown.length) throw new ImportFileError(`Unknown column(s): ${unknown.slice(0, 5).join(', ').slice(0, 200)}`);

  const lines = table.slice(1)
    .map((cells, i) => ({ cells, rowNumber: i + 2 }))
    .filter((l) => l.cells.some((c) => c.trim() !== ''));
  if (!lines.length) throw new ImportFileError('The file has no standard rows');
  if (lines.length > MAX_STANDARD_ROWS) throw new ImportFileError(`At most ${MAX_STANDARD_ROWS} rows can be imported at once`);

  const byKey = new Map<string, StandardRow>();
  const out: StandardRow[] = [];
  for (const { cells, rowNumber } of lines) {
    const value = (f: Field) => clean(cells[columns.get(f) ?? -1] ?? '');
    const body = value('body').toUpperCase();
    const status = value('status').toUpperCase();
    const row: StandardRow = {
      rowNumbers: [rowNumber], code: value('code'),
      body: (STANDARD_BODIES as readonly string[]).includes(body) ? (body as Body) : '',
      title: value('title'), edition: value('edition'), customerCode: value('customerCode').toUpperCase(),
      status: status === 'ACTIVE' || status === 'INACTIVE' ? status : '', errors: [],
    };
    if (body && !row.body) addError(row, 'body', `Use one of ${STANDARD_BODIES.join(', ')}, or leave it empty`);
    if (status && !row.status) addError(row, 'status', 'Use ACTIVE or INACTIVE, or leave it empty');
    const checked = standardSchema.safeParse({
      code: row.code, body: row.body || 'OTHER', title: row.title || row.code, edition: row.edition || null,
      customerId: null, status: 'ACTIVE',
    });
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        const field = String(issue.path[0]) as Field;
        // Without a title the number is used, so one wrong number is reported only once.
        if (field === 'title' && !row.title) continue;
        addError(row, COLUMN[field] ?? field, issue.message);
      }
    }

    const key = standardKey(row.code);
    const first = key ? byKey.get(key) : undefined;
    if (!first) {
      if (key) byKey.set(key, row);
      out.push(row);
      continue;
    }
    // A number written twice is one standard, as long as the rows agree.
    first.rowNumbers.push(rowNumber);
    for (const e of row.errors) addError(first, e.column, e.message);
    for (const f of ['body', 'title', 'edition', 'customerCode', 'status'] as const) {
      if (first[f] && row[f] && first[f] !== row[f]) {
        addError(first, COLUMN[f], `The rows of this standard give two different values for ${COLUMN[f]}`);
      } else if (!first[f]) Object.assign(first, { [f]: row[f] });
    }
  }
  return out;
}

export interface ExistingStandard {
  id: number; code: string; body: string; title: string; edition: string | null; customerId: number | null; status: string;
}
export interface ImportCustomer { id: number; code: string }
export type ImportMode = 'skip' | 'update';
export type Changes = Partial<Pick<ExistingStandard, 'body' | 'title' | 'edition' | 'customerId' | 'status'>>;
export interface PlannedStandard extends StandardRow {
  action: 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR';
  existingId: number | null;
  /** The values a new standard would be saved with; null for a saved one. */
  create: (Required<Changes> & { code: string }) | null;
  /** Only the values that would change. An empty cell never clears a saved value. */
  changes: Changes;
}

export function planStandards(
  rows: StandardRow[], existing: ExistingStandard[], customers: ImportCustomer[], mode: ImportMode,
): PlannedStandard[] {
  const saved = new Map(existing.map((s) => [standardKey(s.code), s]));
  const customerIds = new Map(customers.map((c) => [c.code.toUpperCase(), c.id]));
  return rows.map((source): PlannedStandard => {
    const row: StandardRow = { ...source, errors: [...source.errors] };
    const match = saved.get(standardKey(row.code));
    // A kept standard is not changed, so its other cells do not have to fit the saved record.
    const applies = !match || mode === 'update';
    let customerId: number | null = null;
    if (row.customerCode && applies) {
      const found = customerIds.get(row.customerCode);
      const body = row.body || match?.body || 'CUSTOMER';
      if (found === undefined) addError(row, 'customer_code', 'There is no active customer with this code');
      else if (body !== 'CUSTOMER') addError(row, 'customer_code', 'Only a standard with body CUSTOMER has a customer');
      else customerId = found;
    }

    const changes: Changes = {};
    let create: PlannedStandard['create'] = null;
    if (!match) {
      create = {
        code: row.code, body: row.body || (row.customerCode ? 'CUSTOMER' : bodyFromNumber(row.code)),
        title: row.title || row.code, edition: row.edition || null, customerId, status: row.status || 'ACTIVE',
      };
    } else if (mode === 'update') {
      for (const f of ['body', 'title', 'edition', 'status'] as const) {
        if (row[f] && row[f] !== match[f]) Object.assign(changes, { [f]: row[f] });
      }
      if (customerId !== null && customerId !== match.customerId) changes.customerId = customerId;
      // A standard that stops being customer-specific loses its customer.
      if (changes.body && changes.body !== 'CUSTOMER' && match.customerId !== null) changes.customerId = null;
    }
    const action = row.errors.length ? 'ERROR' : !match ? 'CREATE' : Object.keys(changes).length ? 'UPDATE' : 'SKIP';
    return { ...row, action, existingId: match?.id ?? null, create, changes };
  });
}

export function standardTotals(rows: PlannedStandard[]) {
  const count = (action: PlannedStandard['action']) => rows.filter((r) => r.action === action).length;
  return {
    fileRows: rows.reduce((n, r) => n + r.rowNumbers.length, 0), records: rows.length,
    create: count('CREATE'), update: count('UPDATE'), skip: count('SKIP'), invalid: count('ERROR'),
    combined: rows.filter((r) => r.rowNumbers.length > 1).length,
    nameFromCode: rows.filter((r) => r.action === 'CREATE' && !r.title).length,
  };
}
