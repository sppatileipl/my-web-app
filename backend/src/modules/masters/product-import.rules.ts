/** Pure CSV reading, row checks and planning for the product import. No database access. */
import { decodeCsv, ImportFileError, parseCsv } from '../equipment/import.rules';
import { createProductSchema } from './masters.validation';

export { ImportFileError };
export const MAX_PRODUCT_ROWS = 5000;
const MAX_CATEGORY = 80;

type Field = 'code' | 'name' | 'category' | 'status';
/** Accepted column headings, after lower-casing and replacing spaces and punctuation with "_". */
const HEADINGS: Record<string, Field> = {
  product_code: 'code', code: 'code', name: 'name', product_name: 'name',
  category: 'category', reference_standard: 'category', status: 'status',
};
/** Columns that spreadsheets of product lists commonly carry; they are not imported. */
const IGNORED = ['sr_no', 'srno', 's_no', 'remark', 'remarks', ''];

const heading = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const clean = (v: string) => v.trim().replace(/\s+/g, ' ');

export interface ProductRow {
  /** Line numbers as a spreadsheet shows them: the header is row 1. More than one when rows were combined. */
  rowNumbers: number[];
  code: string;
  /** Empty when the file gives none. */
  name: string;
  category: string;
  status: '' | 'ACTIVE' | 'INACTIVE';
  errors: { column: string; message: string }[];
}

export function readProducts(bytes: Uint8Array): ProductRow[] {
  const table = parseCsv(decodeCsv(bytes));
  const header = (table[0] ?? []).map(heading);
  const columns = new Map<Field, number>();
  const unknown: string[] = [];
  header.forEach((h, i) => {
    const field = Object.prototype.hasOwnProperty.call(HEADINGS, h) ? HEADINGS[h] : undefined;
    if (!field) {
      if (!IGNORED.includes(h)) unknown.push(table[0][i].trim());
    } else if (columns.has(field)) {
      throw new ImportFileError(`Two columns give the ${field}. Keep only one of them.`);
    } else columns.set(field, i);
  });
  if (!columns.has('code')) throw new ImportFileError('The first row must have a "product_code" column');
  if (unknown.length) throw new ImportFileError(`Unknown column(s): ${unknown.slice(0, 5).join(', ').slice(0, 200)}`);

  const lines = table.slice(1)
    .map((cells, i) => ({ cells, rowNumber: i + 2 }))
    .filter((l) => l.cells.some((c) => c.trim() !== ''));
  if (!lines.length) throw new ImportFileError('The file has no product rows');
  if (lines.length > MAX_PRODUCT_ROWS) throw new ImportFileError(`At most ${MAX_PRODUCT_ROWS} rows can be imported at once`);

  const rows = lines.map(({ cells, rowNumber }): ProductRow => {
    const value = (f: Field) => clean(cells[columns.get(f) ?? -1] ?? '');
    const status = value('status').toUpperCase();
    const row: ProductRow = {
      rowNumbers: [rowNumber], code: value('code').toUpperCase(), name: value('name'), category: value('category'),
      status: status === 'ACTIVE' || status === 'INACTIVE' ? status : '', errors: [],
    };
    if (status && !row.status) row.errors.push({ column: 'status', message: 'Use ACTIVE or INACTIVE, or leave it empty' });
    const checked = createProductSchema.safeParse({
      code: row.code, name: row.name || row.code, category: row.category || null,
    });
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        const column = String(issue.path[0]);
        // Without a name the code is used, so one wrong code is reported only once.
        if (column === 'name' && !row.name) continue;
        const shown = column === 'code' ? 'product_code' : column;
        if (!row.errors.some((e) => e.column === shown)) row.errors.push({ column: shown, message: issue.message });
      }
    }
    return row;
  });
  return combine(rows);
}

/** One product may be listed under several categories (for example two reference standards). */
function combine(rows: ProductRow[]): ProductRow[] {
  const byCode = new Map<string, ProductRow>();
  const out: ProductRow[] = [];
  for (const row of rows) {
    const first = row.code ? byCode.get(row.code) : undefined;
    if (!first) {
      if (row.code) byCode.set(row.code, row);
      out.push(row);
      continue;
    }
    first.rowNumbers.push(...row.rowNumbers);
    first.errors.push(...row.errors);
    for (const key of ['name', 'status'] as const) {
      if (first[key] && row[key] && first[key] !== row[key]) {
        first.errors.push({ column: key, message: `The rows of this code give two different values for ${key}` });
      }
    }
    first.name ||= row.name;
    first.status ||= row.status;
    const parts = first.category ? first.category.split('; ') : [];
    if (row.category && !parts.some((p) => p.toLowerCase() === row.category.toLowerCase())) parts.push(row.category);
    first.category = parts.join('; ');
    if (first.category.length > MAX_CATEGORY && !first.errors.some((e) => e.column === 'category')) {
      first.errors.push({ column: 'category', message: `The combined categories are longer than ${MAX_CATEGORY} characters` });
    }
  }
  return out;
}

export interface ExistingProduct { id: number; code: string; name: string; category: string | null; status: string }
export type ImportMode = 'skip' | 'update';
export interface Planned extends ProductRow {
  action: 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR';
  existingId: number | null;
  /** Only the values that would change. An empty cell never clears a saved value. */
  changes: Partial<Pick<ExistingProduct, 'name' | 'category' | 'status'>>;
}

export function planImport(rows: ProductRow[], existing: ExistingProduct[], mode: ImportMode): Planned[] {
  const saved = new Map<string, ExistingProduct[]>();
  for (const p of existing) {
    const key = p.code.toUpperCase();
    saved.set(key, [...(saved.get(key) ?? []), p]);
  }
  return rows.map((row): Planned => {
    const matches = saved.get(row.code) ?? [];
    const match = matches[0];
    const changes: Planned['changes'] = {};
    if (match && mode === 'update') {
      for (const key of ['name', 'category', 'status'] as const) {
        if (row[key] && row[key] !== match[key]) changes[key] = row[key];
      }
    }
    const action = row.errors.length ? 'ERROR' : !match ? 'CREATE' : Object.keys(changes).length ? 'UPDATE' : 'SKIP';
    return { ...row, action, existingId: match?.id ?? null, changes };
  });
}

export function totalsOf(rows: Planned[]) {
  const count = (action: Planned['action']) => rows.filter((r) => r.action === action).length;
  return {
    fileRows: rows.reduce((n, r) => n + r.rowNumbers.length, 0), records: rows.length,
    create: count('CREATE'), update: count('UPDATE'), skip: count('SKIP'), invalid: count('ERROR'),
    combined: rows.filter((r) => r.rowNumbers.length > 1).length,
    nameFromCode: rows.filter((r) => r.action === 'CREATE' && !r.name).length,
  };
}
