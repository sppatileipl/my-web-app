import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/modules/equipment/equipment.policy';
import {
  calibrationSchema, createEquipmentSchema, maintenanceActionSchema,
} from '../src/modules/equipment/equipment.validation';
import { ROLES, PERMISSIONS } from '../src/config/permissions';

const grants = (code: string) => ROLES.find((r) => r.code === code)!.permissions as string[];
const TODAY = '2026-11-28';
const facts = { status: 'ACTIVE', calibrationRequired: true, calibrationResult: 'PASS', calibrationDueDate: '2027-06-01', recalibrationPending: false };

test('date arithmetic clamps to the month end', () => {
  assert.equal(p.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(p.addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(p.addMonths('2026-11-15', 12), '2027-11-15');
  assert.equal(p.addMonths('2026-11-30', 3), '2027-02-28');
  assert.equal(p.addDays('2026-12-15', 30), '2027-01-14');
});

test('calibration state boundaries', () => {
  const state = (due: string) => p.calibrationState({ ...facts, calibrationDueDate: due }, TODAY);
  assert.equal(state('2026-11-27'), 'OVERDUE');
  assert.equal(state(TODAY), 'DUE_SOON');
  assert.equal(state('2026-12-28'), 'DUE_SOON');
  assert.equal(state('2026-12-29'), 'VALID');
  assert.equal(p.calibrationState({ ...facts, calibrationResult: null }, TODAY), 'NOT_CALIBRATED');
  assert.equal(p.calibrationState({ ...facts, calibrationResult: 'FAIL', calibrationDueDate: null }, TODAY), 'FAILED');
  assert.equal(p.calibrationState({ ...facts, recalibrationPending: true }, TODAY), 'RECALIBRATION_REQUIRED');
  assert.equal(p.calibrationState({ ...facts, calibrationRequired: false, calibrationResult: null }, TODAY), 'NOT_REQUIRED');
});

test('expired or invalid equipment is blocked for new jobs', () => {
  assert.deepEqual(p.blockReasons(facts, TODAY), []);
  // Valid on the due date, blocked for any job that ends later.
  assert.deepEqual(p.blockReasons(facts, '2027-06-01'), []);
  assert.deepEqual(p.blockReasons(facts, '2027-06-02'), ['CALIBRATION_EXPIRED']);
  assert.deepEqual(p.blockReasons({ ...facts, calibrationResult: null }, TODAY), ['NOT_CALIBRATED']);
  assert.deepEqual(p.blockReasons({ ...facts, calibrationResult: 'FAIL' }, TODAY), ['CALIBRATION_FAILED']);
  assert.deepEqual(p.blockReasons({ ...facts, recalibrationPending: true }, TODAY), ['RECALIBRATION_REQUIRED']);
  for (const status of ['UNDER_MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED']) {
    assert.deepEqual(p.blockReasons({ ...facts, status }, TODAY), ['STATUS_NOT_ACTIVE']);
  }
  assert.deepEqual(p.blockReasons({ ...facts, calibrationResult: 'LIMITED' }, TODAY), []);
});

const cal = (id: number, date: string, result = 'PASS', created = `${date}T05:00:00Z`) =>
  ({ id, calibrationDate: date, nextDueDate: result === 'FAIL' ? null : p.addMonths(date, 12), result, createdAt: new Date(created) });
const job = (over: Partial<p.MaintenanceRow> = {}): p.MaintenanceRow => ({
  maintenanceType: 'BREAKDOWN', status: 'COMPLETED', scheduledDate: '2026-06-01', completedOn: '2026-06-05',
  completedAt: new Date('2026-06-05T08:00:00Z'), nextDueDate: null, recalibrationRequired: true, ...over,
});

test('the newest calibration by date is in force, whatever the entry order', () => {
  const rows = [cal(1, '2026-05-01'), cal(2, '2025-05-01', 'FAIL')];
  assert.equal(p.deriveSummary(rows, []).calibrationDueDate, '2027-05-01');
  assert.equal(p.deriveSummary([...rows, cal(3, '2026-07-01', 'FAIL')], []).calibrationResult, 'FAIL');
  assert.equal(p.deriveSummary([], []).calibrationResult, null);
});

test('repair that needs recalibration is cleared only by a later calibration', () => {
  const pending = (rows: p.CalibrationRow[], m = job()) => p.deriveSummary(rows, [m]).recalibrationPending;
  assert.equal(pending([]), true);
  assert.equal(pending([cal(1, '2026-05-01')]), true);
  assert.equal(pending([cal(1, '2026-06-06')]), false);
  // Same day: only a record entered after the repair was completed counts.
  assert.equal(pending([cal(1, '2026-06-05', 'PASS', '2026-06-05T07:00:00Z')]), true);
  assert.equal(pending([cal(1, '2026-06-05', 'PASS', '2026-06-05T09:00:00Z')]), false);
  assert.equal(pending([], job({ recalibrationRequired: false })), false);
  assert.equal(pending([], job({ status: 'CANCELLED' })), false);
});

test('maintenance due date', () => {
  const done = job({ maintenanceType: 'PREVENTIVE', nextDueDate: '2026-12-05', recalibrationRequired: false });
  assert.equal(p.deriveSummary([], [done]).maintenanceDueDate, '2026-12-05');
  const booked = job({ maintenanceType: 'PREVENTIVE', status: 'SCHEDULED', scheduledDate: '2026-12-20', completedOn: null, completedAt: null });
  assert.equal(p.deriveSummary([], [done, booked]).maintenanceDueDate, '2026-12-20');
  assert.equal(p.deriveSummary([], [job({ status: 'SCHEDULED' })]).maintenanceDueDate, null);
});

test('status and maintenance transitions', () => {
  assert.deepEqual(p.manualStatusTargets('ACTIVE'), ['OUT_OF_SERVICE', 'RETIRED']);
  assert.deepEqual(p.manualStatusTargets('UNDER_MAINTENANCE'), []);
  assert.deepEqual(p.manualStatusTargets('RETIRED'), []);
  assert.deepEqual(p.maintenanceActions('IN_PROGRESS'), ['complete', 'cancel']);
  assert.deepEqual(p.maintenanceActions('COMPLETED'), []);
});

test('returning out-of-service equipment needs equipment.manage', () => {
  const engineer = grants('LAB_ENGINEER');
  assert.equal(p.mayFinishAs('OUT_OF_SERVICE', 'ACTIVE', engineer), false);
  assert.equal(p.mayFinishAs('OUT_OF_SERVICE', 'OUT_OF_SERVICE', engineer), true);
  assert.equal(p.mayFinishAs('ACTIVE', 'ACTIVE', engineer), true);
  assert.equal(p.mayFinishAs('OUT_OF_SERVICE', 'ACTIVE', grants('LAB_MANAGER')), true);
});

const equipment = {
  equipmentCode: 'eq-001', name: 'Insulation Tester', category: null, make: 'Acme', model: 'X1', serialNumber: 'S1',
  location: 'Lab 1', rangeAccuracy: null, commissionedOn: null, remarks: null, calibrationRequired: true,
  calibrationIntervalMonths: 12, maintenanceIntervalMonths: null,
};

test('equipment validation', () => {
  assert.equal(createEquipmentSchema.parse(equipment).equipmentCode, 'EQ-001');
  for (const bad of [
    { calibrationIntervalMonths: null }, { equipmentCode: 'EQ/001' }, { equipmentCode: 'E' },
    { commissionedOn: '2999-01-01' }, { commissionedOn: '2026-02-30' }, { status: 'RETIRED' }, { serialNumber: ' ' },
  ]) {
    assert.equal(createEquipmentSchema.safeParse({ ...equipment, ...bad }).success, false, JSON.stringify(bad));
  }
});

const record = {
  calibrationDate: '2026-01-10', nextDueDate: '2027-01-10', result: 'PASS', calibrationType: 'EXTERNAL',
  agency: 'Cal Lab', certificateNumber: 'C-1', referenceStandard: null, remarks: null,
};

test('calibration validation', () => {
  const ok = (v: object) => calibrationSchema.safeParse({ ...record, ...v }).success;
  assert.equal(ok({}), true);
  assert.equal(ok({ nextDueDate: null }), true);
  assert.equal(ok({ nextDueDate: '2026-01-10' }), false);
  assert.equal(ok({ nextDueDate: '2037-01-10' }), false);
  assert.equal(ok({ calibrationDate: '2999-01-01', nextDueDate: null }), false);
  assert.equal(ok({ calibrationDate: 'abc' }), false);
  assert.equal(ok({ result: 'FAIL', remarks: 'Out of tolerance' }), false);
  assert.equal(ok({ result: 'FAIL', nextDueDate: null }), false);
  assert.equal(ok({ result: 'FAIL', nextDueDate: null, remarks: 'Out of tolerance' }), true);
  assert.equal(ok({ result: 'LIMITED' }), false);
});

test('each maintenance action requires its record fields', () => {
  const ok = (v: object) => maintenanceActionSchema.safeParse({ version: 1, ...v }).success;
  assert.equal(ok({ action: 'start', startedOn: '2026-01-01' }), true);
  assert.equal(ok({ action: 'start' }), false);
  assert.equal(ok({ action: 'cancel' }), false);
  assert.equal(ok({ action: 'cancel', reason: 'Not needed' }), true);
  const done = {
    action: 'complete', startedOn: null, completedOn: '2026-01-02', actionTaken: 'Replaced fuse', performedByName: 'Vendor',
    cost: 1250.5, nextDueDate: null, recalibrationRequired: false, statusAfter: 'ACTIVE',
  };
  assert.equal(ok(done), true);
  assert.equal(ok({ ...done, statusAfter: 'RETIRED' }), false);
  assert.equal(ok({ ...done, cost: -1 }), false);
  assert.equal(ok({ ...done, completedOn: '2999-01-01' }), false);
});

test('equipment permissions by role', () => {
  assert.equal(PERMISSIONS.filter((x) => x.code.startsWith('equipment.')).length, 5);
  assert.ok(grants('LAB_MANAGER').includes('equipment.manage'));
  assert.ok(grants('LAB_ENGINEER').includes('equipment.calibrate'));
  assert.equal(grants('LAB_ENGINEER').includes('equipment.manage'), false);
  for (const r of ['QA_ENGINEER', 'AUDITOR']) {
    assert.deepEqual(grants(r).filter((g) => g.startsWith('equipment.')), ['equipment.view']);
  }
  for (const r of ['DEPT_REQUESTER', 'DEPT_HEAD']) assert.equal(grants(r).some((g) => g.startsWith('equipment.')), false);
});
