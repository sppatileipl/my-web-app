/** Pure CSV reading and row validation for the equipment import. No database access. */
import { z } from 'zod';
import { addMonths } from './equipment.policy';
import { calibrationSchema, createEquipmentSchema } from './equipment.validation';

export const MAX_IMPORT_ROWS = 500;

export const EQUIPMENT_COLUMNS = [
  'equipment_id', 'name', 'category', 'make', 'model', 'serial_number', 'location', 'range_accuracy',
  'commissioned_on', 'calibration_required', 'calibration_interval_months', 'maintenance_interval_months', 'remarks',
] as const;
/** The last calibration of the machine. Leave all of these empty when there is none. */
export const CALIBRATION_COLUMNS = [
  'calibration_date', 'next_due_date', 'result', 'calibration_type', 'calibrated_by', 'certificate_number',
  'reference_standard', 'calibration_remarks',
] as const;
export const IMPORT_COLUMNS = [...EQUIPMENT_COLUMNS, ...CALIBRATION_COLUMNS];
type Column = (typeof EQUIPMENT_COLUMNS)[number] | (typeof CALIBRATION_COLUMNS)[number];

/** A problem with the file as a whole. */
export class ImportFileError extends Error {}

export function decodeCsv(bytes: Uint8Array): string {
  try {
    // TextDecoder also removes the byte order mark that Excel writes.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (text.includes('\u0000')) throw new Error('binary');
    return text;
  } catch {
    throw new ImportFileError('The file is not UTF-8 text. In Excel use Save As and choose "CSV UTF-8 (Comma delimited)".');
  }
}

/** RFC 4180 reader: quoted cells may hold delimiters, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0];
  // Some regional settings make Excel write semicolons.
  const delimiter = !firstLine.includes(',') && firstLine.includes(';') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(cell); cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else {
      cell += c;
    }
  }
  if (quoted) throw new ImportFileError('The file has a quote that is never closed');
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/**
 * Accepts YYYY-MM-DD, DD-MM-YYYY and DD/MM/YYYY (day first, as used in India).
 * Anything else is returned unchanged so that validation rejects it.
 */
export function normaliseDate(value: string): string {
  const m = value.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/);
  return m ? `${m[4]}-${m[3].padStart(2, '0')}-${m[1].padStart(2, '0')}` : value;
}

const word = (v: string) => v.toUpperCase().replace(/[\s_-]+/g, ' ').trim();
const RESULTS: Record<string, string> = {
  PASS: 'PASS', LIMITED: 'LIMITED', 'PASS WITH LIMITATION': 'LIMITED', FAIL: 'FAIL',
};

export type EquipmentInput = z.output<typeof createEquipmentSchema>;
export type CalibrationInput = z.output<typeof calibrationSchema>;
export interface ImportRow {
  /** Line number as a spreadsheet shows it: the header is row 1. */
  rowNumber: number;
  equipmentId: string;
  name: string;
  equipment: EquipmentInput | null;
  calibration: CalibrationInput | null;
  errors: { column: string; message: string }[];
}

const FIELD_COLUMN: Record<string, Column> = {
  equipmentCode: 'equipment_id', serialNumber: 'serial_number', rangeAccuracy: 'range_accuracy',
  commissionedOn: 'commissioned_on', calibrationRequired: 'calibration_required',
  calibrationIntervalMonths: 'calibration_interval_months', maintenanceIntervalMonths: 'maintenance_interval_months',
  calibrationDate: 'calibration_date', nextDueDate: 'next_due_date', calibrationType: 'calibration_type',
  agency: 'calibrated_by', certificateNumber: 'certificate_number', referenceStandard: 'reference_standard',
};

function readRow(get: (c: Column) => string, rowNumber: number): ImportRow {
  const errors: ImportRow['errors'] = [];
  const add = (column: string, message: string) => {
    if (!errors.some((e) => e.column === column)) errors.push({ column, message });
  };
  const optional = (c: Column) => get(c) || null;
  const months = (c: Column) => {
    const v = get(c);
    if (!v) return null;
    if (/^\d+$/.test(v)) return Number(v);
    add(c, 'Use a whole number of months');
    return null;
  };

  const required = word(get('calibration_required'));
  if (!['', 'YES', 'NO'].includes(required)) add('calibration_required', 'Use Yes or No');

  const equipment = createEquipmentSchema.safeParse({
    equipmentCode: get('equipment_id'), name: get('name'), category: optional('category'), make: get('make'),
    model: get('model'), serialNumber: get('serial_number'), location: get('location'),
    rangeAccuracy: optional('range_accuracy'),
    commissionedOn: get('commissioned_on') ? normaliseDate(get('commissioned_on')) : null,
    remarks: optional('remarks'), calibrationRequired: required !== 'NO',
    calibrationIntervalMonths: months('calibration_interval_months'),
    maintenanceIntervalMonths: months('maintenance_interval_months'),
  });
  if (!equipment.success) {
    for (const i of equipment.error.issues) add(FIELD_COLUMN[String(i.path[0])] ?? String(i.path[0]), i.message);
  }

  let calibration: CalibrationInput | null = null;
  if (CALIBRATION_COLUMNS.some((c) => get(c))) {
    const result = word(get('result'));
    if (!RESULTS[result]) add('result', 'Use Pass, Limited or Fail');
    const type = word(get('calibration_type'));
    if (type !== 'INTERNAL' && type !== 'EXTERNAL') add('calibration_type', 'Use Internal or External');
    const parsed = calibrationSchema.safeParse({
      calibrationDate: normaliseDate(get('calibration_date')),
      nextDueDate: get('next_due_date') ? normaliseDate(get('next_due_date')) : null,
      result: RESULTS[result] ?? 'PASS',
      calibrationType: type === 'INTERNAL' ? 'INTERNAL' : 'EXTERNAL',
      agency: get('calibrated_by'), certificateNumber: get('certificate_number'),
      referenceStandard: optional('reference_standard'), remarks: optional('calibration_remarks'),
    });
    if (!parsed.success) {
      for (const i of parsed.error.issues) {
        const field = String(i.path[0]);
        add(field === 'remarks' ? 'calibration_remarks' : FIELD_COLUMN[field] ?? field, i.message);
      }
    } else if (parsed.data.result !== 'FAIL' && !parsed.data.nextDueDate) {
      const interval = equipment.success ? equipment.data.calibrationIntervalMonths : null;
      if (interval) calibration = { ...parsed.data, nextDueDate: addMonths(parsed.data.calibrationDate, interval) };
      else add('next_due_date', 'Give the due date or a calibration interval');
    } else {
      calibration = parsed.data;
    }
  }

  const ok = !errors.length;
  return {
    rowNumber, equipmentId: get('equipment_id').toUpperCase(), name: get('name'),
    equipment: ok && equipment.success ? equipment.data : null,
    calibration: ok ? calibration : null,
    errors,
  };
}

export function readImport(bytes: Uint8Array): ImportRow[] {
  const table = parseCsv(decodeCsv(bytes));
  if (!table.length) throw new ImportFileError('The file is empty');
  const header = table[0].map((h) => h.trim().toLowerCase());
  // Excel can add empty trailing columns.
  while (header.length && !header[header.length - 1]) header.pop();

  const unknown = header.filter((h) => !(IMPORT_COLUMNS as string[]).includes(h));
  if (unknown.length) throw new ImportFileError(`Unknown column: ${unknown.map((h) => h || '(blank)').join(', ')}. Use the template.`);
  const repeated = header.filter((h, i) => header.indexOf(h) !== i);
  if (repeated.length) throw new ImportFileError(`Column appears twice: ${repeated.join(', ')}`);
  const missing = IMPORT_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new ImportFileError(`Missing column: ${missing.join(', ')}. Use the template.`);

  const rows: ImportRow[] = [];
  table.slice(1).forEach((cells, index) => {
    if (cells.every((c) => !c.trim())) return;
    const rowNumber = index + 2;
    const row = readRow((c) => (cells[header.indexOf(c)] ?? '').trim(), rowNumber);
    if (cells.slice(header.length).some((c) => c.trim())) {
      row.errors.push({ column: 'row', message: 'There are more cells than columns. Check commas and quotes.' });
      row.equipment = null;
      row.calibration = null;
    }
    rows.push(row);
  });
  if (!rows.length) throw new ImportFileError('The file has no data rows');
  if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError(`Import at most ${MAX_IMPORT_ROWS} rows at a time`);

  const seen = new Map<string, number>();
  for (const row of rows) {
    if (!row.equipmentId) continue;
    const first = seen.get(row.equipmentId);
    if (first === undefined) { seen.set(row.equipmentId, row.rowNumber); continue; }
    row.errors.push({ column: 'equipment_id', message: `Same ID as row ${first}. Use one row per machine.` });
    row.equipment = null;
    row.calibration = null;
  }
  return rows;
}
