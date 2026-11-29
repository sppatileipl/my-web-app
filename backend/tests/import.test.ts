import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../src/modules/equipment/import.rules';
import { ROLES, grantsToApply } from '../src/config/permissions';

const bytes = (s: string) => new TextEncoder().encode(s);
const BASE: Record<string, string> = {
  equipment_id: 'imp-001', name: 'Insulation Tester', make: 'Acme', model: 'X1', serial_number: 'S1', location: 'Lab',
  calibration_required: 'Yes', calibration_interval_months: '12',
};
const CAL: Record<string, string> = {
  calibration_date: '10-01-2026', result: 'Pass', calibration_type: 'External', calibrated_by: 'Cal Lab',
  certificate_number: 'C-1',
};
const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
const csv = (...rows: Record<string, string>[]) =>
  [r.IMPORT_COLUMNS.join(','), ...rows.map((row) => r.IMPORT_COLUMNS.map((c) => quote(row[c] ?? '')).join(','))].join('\r\n');
const read = (...rows: Record<string, string>[]) => r.readImport(bytes(csv(...rows)));
const columnsWithErrors = (row: Record<string, string>) => read(row)[0].errors.map((e) => e.column);

test('CSV reader handles quotes, commas, line breaks, semicolons and the byte order mark', () => {
  assert.deepEqual(r.parseCsv('a,b\r\n"x, y","say ""hi""\nagain"\r\n'), [['a', 'b'], ['x, y', 'say "hi"\nagain']]);
  assert.deepEqual(r.parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
  assert.equal(r.decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x61])), 'a');
  assert.throws(() => r.parseCsv('a\n"open'), r.ImportFileError);
});

test('a file that is not UTF-8 is refused with advice', () => {
  assert.throws(() => r.decodeCsv(new Uint8Array([0x61, 0xe9, 0x62])), /CSV UTF-8/);
});

test('dates are read day first', () => {
  for (const v of ['2026-03-04', '04-03-2026', '4/3/2026', '04.03.2026']) assert.equal(r.normaliseDate(v), '2026-03-04');
  assert.equal(r.normaliseDate('04-03-26'), '04-03-26');
  assert.deepEqual(columnsWithErrors({ ...BASE, ...CAL, calibration_date: '04-03-26' }), ['calibration_date']);
});

test('equipment without and with calibration; due date comes from the interval', () => {
  const [plain, withCal] = read(BASE, { ...BASE, ...CAL, equipment_id: 'imp-002', name: 'मेगर, "A" प्रकार' });
  assert.deepEqual(plain.errors, []);
  assert.equal(plain.equipment!.equipmentCode, 'IMP-001');
  assert.equal(plain.calibration, null);
  assert.deepEqual(withCal.errors, []);
  assert.equal(withCal.name, 'मेगर, "A" प्रकार');
  assert.equal(withCal.calibration!.calibrationDate, '2026-01-10');
  assert.equal(withCal.calibration!.nextDueDate, '2027-01-10');
  assert.equal(withCal.rowNumber, 3);
});

test('row errors name the column', () => {
  assert.deepEqual(columnsWithErrors({ ...BASE, name: '' }), ['name']);
  assert.deepEqual(columnsWithErrors({ ...BASE, calibration_interval_months: '' }), ['calibration_interval_months']);
  assert.deepEqual(columnsWithErrors({ ...BASE, calibration_interval_months: '1 year' }), ['calibration_interval_months']);
  assert.deepEqual(columnsWithErrors({ ...BASE, calibration_required: 'maybe' }), ['calibration_required']);
  assert.deepEqual(columnsWithErrors({ ...BASE, ...CAL, result: 'OK' }), ['result']);
  assert.deepEqual(columnsWithErrors({ ...BASE, ...CAL, certificate_number: '' }), ['certificate_number']);
  assert.deepEqual(columnsWithErrors({ ...BASE, ...CAL, result: 'Fail' }), ['calibration_remarks']);
  assert.deepEqual(columnsWithErrors({ ...BASE, ...CAL, calibration_date: '01-01-2999' }), ['calibration_date']);
  // A single filled calibration cell means the whole calibration is required.
  assert.ok(columnsWithErrors({ ...BASE, certificate_number: 'C-9' }).includes('calibration_date'));
  assert.deepEqual(
    columnsWithErrors({ ...BASE, ...CAL, calibration_required: 'No', calibration_interval_months: '' }), ['next_due_date']);
});

test('result words and fail rows', () => {
  const [limited] = read({ ...BASE, ...CAL, result: 'pass with limitation', calibration_remarks: 'Range limited' });
  assert.equal(limited.calibration!.result, 'LIMITED');
  const [failed] = read({ ...BASE, ...CAL, result: 'FAIL', calibration_remarks: 'Out of tolerance' });
  assert.equal(failed.calibration!.nextDueDate, null);
});

test('an invalid row never carries data to be saved', () => {
  const [row] = read({ ...BASE, ...CAL, result: 'OK' });
  assert.equal(row.equipment, null);
  assert.equal(row.calibration, null);
});

test('duplicate IDs inside a file are refused, whatever the case', () => {
  const rows = read(BASE, { ...BASE, equipment_id: 'IMP-001' });
  assert.equal(rows[0].errors.length, 0);
  assert.match(rows[1].errors[0].message, /row 2/);
  assert.equal(rows[1].equipment, null);
});

test('header, size and shape of the file are checked', () => {
  const header = r.IMPORT_COLUMNS.join(',');
  assert.throws(() => r.readImport(bytes('')), /empty/);
  assert.throws(() => r.readImport(bytes(header)), /no data rows/);
  assert.throws(() => r.readImport(bytes(`${header},password\nx`)), /Unknown column/);
  assert.throws(() => r.readImport(bytes('equipment_id,name\nA,B')), /Missing column/);
  assert.throws(() => read(...Array.from({ length: 501 }, (_, i) => ({ ...BASE, equipment_id: `IMP-${i}` }))), /at most 500/);
  const extra = r.readImport(bytes(`${csv(BASE)},surplus`));
  assert.equal(extra[0].errors[0].column, 'row');
  // Blank lines and Excel's empty trailing columns are ignored.
  assert.equal(r.readImport(bytes(`${csv(BASE).replace('\r\n', ',,\r\n')},,\r\n,,,\r\n`)).length, 1);
});

test('only Super Admin gets the import permission by default, also on upgrade', () => {
  for (const role of ROLES) {
    assert.equal(role.permissions.includes('equipment.import'), role.code === 'SUPER_ADMIN', role.code);
    const added = grantsToApply(role.code, role.permissions, false, new Set(['equipment.import']));
    assert.equal(added.includes('equipment.import'), role.code === 'SUPER_ADMIN', role.code);
  }
});
