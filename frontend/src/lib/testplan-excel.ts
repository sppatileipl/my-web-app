/**
 * Reads a test plan from an .xlsx file in the lab's format. The file is read in the browser
 * and only fills the form: nothing is saved until the user saves the draft, and the server
 * then validates it like typed input. No library is needed (.xlsx is a ZIP of XML files).
 */
export const MAX_PLAN_FILE_BYTES = 1024 * 1024;
const MAX_PART_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 60;

export interface ImportedRow { name: string; specification: string; condition: string }
export interface ImportedPlan {
  title: string; referenceStandard: string; planDate: string; noOfSamples: string;
  preparedDesignation: string; approvedDesignation: string; rows: ImportedRow[];
}

class PlanFileError extends Error {}
const notExcel = () => new PlanFileError('This is not a readable .xlsx file.');

async function inflate(data: Uint8Array): Promise<string> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    // Stops a small file that expands to a huge one.
    if (size > MAX_PART_BYTES) throw new PlanFileError('The Excel file is too large inside.');
    parts.push(value);
  }
  return new Blob(parts as BlobPart[]).text();
}

/** Returns a function that gives the text of one file inside the ZIP, or null. */
function openZip(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw notExcel();
  const entries = new Map<string, { method: number; size: number; offset: number }>();
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < view.getUint16(end + 10, true); i++) {
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), offset: view.getUint32(at + 42, true) });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name: string): Promise<string | null> => {
    const entry = entries.get(name);
    if (!entry) return null;
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    const data = bytes.subarray(start, start + entry.size);
    if (entry.method === 8) return inflate(data);
    if (entry.method !== 0 || data.length > MAX_PART_BYTES) throw notExcel();
    return new TextDecoder().decode(data);
  };
}

const xml = (text: string) => new DOMParser().parseFromString(text, 'application/xml');
const tags = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS('*', name));
/** Text of a shared or inline string; phonetic guides are left out. */
const stringOf = (node: Element) =>
  tags(node, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent ?? '').join('');

/** Rows of a sheet in order; each row maps a column number (A = 1) to its text. */
type Row = Map<number, string>;

async function readSheets(buffer: ArrayBuffer): Promise<Row[][]> {
  const file = openZip(buffer);
  const [workbook, rels, shared] = await Promise.all([
    file('xl/workbook.xml'), file('xl/_rels/workbook.xml.rels'), file('xl/sharedStrings.xml'),
  ]);
  if (!workbook || !rels) throw notExcel();
  const strings = shared ? tags(xml(shared), 'si').map(stringOf) : [];
  const targets = new Map(tags(xml(rels), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']));
  const sheets: Row[][] = [];
  for (const sheet of tags(xml(workbook), 'sheet')) {
    if (sheet.getAttribute('state') && sheet.getAttribute('state') !== 'visible') continue;
    const id = sheet.getAttribute('r:id');
    const target = targets.get(id) ?? '';
    const content = await file(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    if (!content) continue;
    sheets.push(tags(xml(content), 'row').map((row) => {
      const cells: Row = new Map();
      for (const c of tags(row, 'c')) {
        const letters = /^[A-Z]+/.exec(c.getAttribute('r') ?? '')?.[0];
        if (!letters) continue;
        const column = [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0);
        const type = c.getAttribute('t');
        const raw = tags(c, 'v')[0]?.textContent ?? '';
        const value = (type === 's' ? strings[Number(raw)] ?? '' : type === 'inlineStr' ? stringOf(c) : raw).replace(/\r/g, '').trim();
        if (value) cells.set(column, value);
      }
      return cells;
    }));
  }
  return sheets;
}

/** 28.08.2023, 28-08-2023 or 28/08/2023 (day first) as 2023-08-28; empty if not a real date. */
function isoDate(text: string): string {
  const m = /\bdate\s*:?\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})/i.exec(text);
  if (!m) return '';
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : '';
}

const append = (before: string, more: string) => [before, more].filter(Boolean).join('\n');

function toPlan(rows: Row[]): ImportedPlan | null {
  const header = rows.findIndex((r) => [...r.values()].some((v) => /test\s*requirement/i.test(v)));
  if (header < 0) return null;
  const columns = [...rows[header]!.entries()];
  const column = (pattern: RegExp) => columns.find(([, v]) => pattern.test(v))?.[0];
  const requirement = column(/test\s*requirement/i)!;
  const specification = column(/specification/i);
  const samples = column(/sample/i);
  const serial = column(/^sr\b/i);
  if (!specification) throw new PlanFileError('The "Specification" column was not found.');

  const plan: ImportedPlan = {
    title: '', referenceStandard: '', planDate: '', noOfSamples: '', preparedDesignation: '', approvedDesignation: '', rows: [],
  };
  for (const value of rows.slice(0, header).flatMap((r) => [...r.values()])) {
    plan.title ||= /^title\s*:\s*(.+)$/i.exec(value)?.[1]?.trim() ?? '';
    // "Stan..." also accepts a misspelt "Standard".
    plan.referenceStandard ||= /reference\s+stan\w*\s*:\s*(.*?)(?=\s{2,}|\s*;|\s*date\s*:|$)/i.exec(value)?.[1]?.trim() ?? '';
    plan.planDate ||= isoDate(value);
  }

  const sampleValues: string[] = [];
  let footer = -1;
  for (let i = header + 1; i < rows.length; i++) {
    const row = rows[i]!;
    if ([...row.values()].some((v) => /^(prepared|approved)\s*by/i.test(v))) { footer = i; break; }
    const name = row.get(requirement) ?? '';
    // The Specification heading spans every column up to "No of samples".
    const last = samples && samples > specification ? samples - 1 : specification + 1;
    const first = row.get(specification) ?? '';
    const rest: string[] = [];
    for (let c = specification + 1; c <= last; c++) rest.push(row.get(c) ?? '');
    const second = rest.filter(Boolean).join(' ');
    const sample = samples ? row.get(samples) : undefined;
    if (sample && !sampleValues.includes(sample)) sampleValues.push(sample);
    if (name || (serial && row.get(serial) && (first || second))) {
      plan.rows.push({ name, specification: first, condition: second });
    } else if (first || second) {
      // A line without a test name continues the test above it.
      const previous = plan.rows[plan.rows.length - 1];
      if (!previous) throw new PlanFileError('A specification is written before the first Test Requirement.');
      previous.specification = append(previous.specification, first);
      previous.condition = append(previous.condition, second);
    }
  }
  plan.noOfSamples = sampleValues.join(', ');

  // The names come from the users of the system; only the designations below them are read.
  if (footer >= 0) {
    const labels = [...rows[footer]!].filter(([, v]) => /^(prepared|approved)\s*by/i.test(v));
    for (const [c, value] of labels) {
      const key = /^prepared/i.test(value) ? 'preparedDesignation' : 'approvedDesignation';
      // The designation may start a column to the right of its label, as long as it is before the next label.
      const next = Math.min(...labels.map(([n]) => n).filter((n) => n > c));
      plan[key] = [...(rows[footer + 1] ?? [])].find(([n]) => n >= c && n < next)?.[1] ?? '';
    }
  }
  return plan;
}

function check(plan: ImportedPlan) {
  if (!plan.rows.length) throw new PlanFileError('No Test Requirement rows were found.');
  if (plan.rows.length > MAX_ROWS) throw new PlanFileError(`At most ${MAX_ROWS} Test Requirement rows are allowed.`);
  plan.rows.forEach((r, i) => {
    if (!r.name) throw new PlanFileError(`Row ${i + 1}: Test Requirement is empty.`);
    if (r.name.length > 200) throw new PlanFileError(`Row ${i + 1}: Test Requirement is longer than 200 characters.`);
    if (r.specification.length > 2000 || r.condition.length > 2000) {
      throw new PlanFileError(`Row ${i + 1}: Specification is longer than 2000 characters.`);
    }
  });
  const limits = [['title', 200], ['referenceStandard', 200], ['noOfSamples', 200], ['preparedDesignation', 120], ['approvedDesignation', 120]] as const;
  for (const [key, max] of limits) {
    if (plan[key].length > max) throw new PlanFileError(`${key} is longer than ${max} characters.`);
  }
}

export async function readTestPlanFile(file: File): Promise<ImportedPlan> {
  if (!/\.xlsx$/i.test(file.name)) throw new PlanFileError('Choose an Excel file ending in .xlsx (save an .xls file as .xlsx first).');
  if (file.size > MAX_PLAN_FILE_BYTES) throw new PlanFileError('The file is larger than 1 MB.');
  let sheets: Row[][];
  try {
    sheets = await readSheets(await file.arrayBuffer());
  } catch (e) {
    throw e instanceof PlanFileError ? e : notExcel();
  }
  for (const rows of sheets) {
    const plan = toPlan(rows);
    if (plan) { check(plan); return plan; }
  }
  throw new PlanFileError('The "Test Requirement" heading was not found. Use the test plan format.');
}
