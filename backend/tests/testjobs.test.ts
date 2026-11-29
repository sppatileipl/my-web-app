import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/modules/testjobs/jobs.policy';
import * as v from '../src/modules/testjobs/jobs.validation';
import { addDays } from '../src/modules/equipment/equipment.policy';
import { todayInIndia } from '../src/modules/requests/requests.policy';
import { evaluate, ParameterDef } from '../src/modules/testmaster/evaluation';
import { PERMISSIONS, ROLES, grantsToApply } from '../src/config/permissions';

const today = todayInIndia();
const engineer = { id: 7, permissions: ['jobs.view', 'results.enter'] };
const manager = { id: 2, permissions: ['jobs.view', 'jobs.assign', 'results.enter'] };
const auditor = { id: 9, permissions: ['jobs.view'] };
const job = (status: string, timerRunning = false) => ({ status, timerRunning, engineerId: 7 });
const allowed = (j: Parameters<typeof p.jobActions>[0], a: p.Actor) =>
  Object.entries(p.jobActions(j, a)).filter(([, on]) => on).map(([k]) => k).sort();

test('what each person can do in each state', () => {
  assert.deepEqual(allowed(job('SCHEDULED'), engineer), ['attach', 'startTimer']);
  assert.deepEqual(allowed(job('IN_PROGRESS'), engineer), ['attach', 'enterResults', 'startTimer', 'submit']);
  assert.deepEqual(allowed(job('IN_PROGRESS', true), engineer), ['attach', 'enterResults', 'stopTimer']);
  assert.deepEqual(allowed(job('SUBMITTED'), engineer), []);
  assert.deepEqual(allowed(job('SUBMITTED'), manager), ['reopen']);
  assert.deepEqual(allowed(job('CANCELLED'), manager), ['remove']);
  assert.deepEqual(allowed(job('SCHEDULED'), manager), ['attach', 'cancel', 'edit', 'remove', 'startTimer']);
  assert.deepEqual(allowed(job('IN_PROGRESS', true), auditor), []);
});

test('another engineer cannot work on the job', () => {
  assert.deepEqual(allowed(job('IN_PROGRESS'), { ...engineer, id: 8 }), []);
});

test('a failed check point or lapsed calibration never leaves a PASS', () => {
  assert.equal(p.jobVerdict('PASS', 0, false), 'PASS');
  assert.equal(p.jobVerdict('PASS', 1, false), 'OBSERVATION');
  assert.equal(p.jobVerdict('PASS', 0, true), 'OBSERVATION');
  assert.equal(p.jobVerdict('NA', 1, false), 'OBSERVATION');
  assert.equal(p.jobVerdict('FAIL', 1, true), 'FAIL');
  assert.equal(p.jobVerdict(null, 1, true), null);
});

test('submission needs complete, valid results and remarks for anything but PASS or N/A', () => {
  const ready = { complete: true, missing: [], problems: [] };
  assert.deepEqual(p.submitBlockers(ready, 'PASS', null), []);
  assert.deepEqual(p.submitBlockers(ready, 'NA', null), []);
  assert.equal(p.submitBlockers(ready, 'FAIL', '  ').length, 1);
  assert.equal(p.submitBlockers(ready, 'OBSERVATION', null).length, 1);
  assert.deepEqual(p.submitBlockers(ready, 'FAIL', 'Sample Z6 stopped working'), []);
  const open = { complete: false, missing: [{ row: 'Z1', key: 'force' }], problems: [] };
  assert.match(p.submitBlockers(open, null, null)[0], /missing \(1\)/);
  // A failure is known early, but the job still cannot be submitted half empty.
  assert.ok(p.submitBlockers(open, 'FAIL', 'x y z').length > 0);
});

test('endurance figures like the shared report give FAIL', () => {
  const cycles: ParameterDef = {
    key: 'cycles', name: 'Cycles completed', kind: 'NUMERIC', scope: 'ROW', min: 300000, max: null,
    nominal: null, decimals: 0, formula: null, required: true,
  };
  const rows = [['Z1', '226000'], ['Z6', '199753'], ['Z20', '300000']].map(([label, value]) => ({ label, values: { cycles: { value } } }));
  const result = evaluate([cycles], { common: {}, rows });
  assert.equal(result.verdict, 'FAIL');
  assert.deepEqual(result.rows.map((r) => r.verdict), ['FAIL', 'FAIL', 'PASS']);
});

test('lapsed calibration is judged against the day the timer stops', () => {
  const m = (calibrationDueDate: string | null, calibrationRequired = true) => ({ calibrationDueDate, calibrationRequired });
  assert.equal(p.lapsedOn([m('2026-11-29')], '2026-11-29').length, 0);
  assert.equal(p.lapsedOn([m('2026-11-28')], '2026-11-29').length, 1);
  assert.equal(p.lapsedOn([m(null)], '2026-11-29').length, 1);
  assert.equal(p.lapsedOn([m(null, false)], '2026-11-29').length, 0);
});

test('job numbers, time and file categories', () => {
  assert.equal(p.formatJobNumber(2026, 7), 'TJ-2026-0007');
  const at = (s: number) => new Date(s * 1000);
  assert.equal(p.totalSeconds([{ startedAt: at(0), stoppedAt: at(60) }, { startedAt: at(100), stoppedAt: null }], at(130)), 90);
  assert.equal(p.resultFileCategory('image/png'), 'PHOTO');
  assert.equal(p.resultFileCategory('text/csv'), 'RAW_DATA');
  assert.equal(p.resultFileCategory('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), 'RAW_DATA');
  assert.equal(p.resultFileCategory('application/pdf'), 'DOCUMENT');
  assert.equal(p.resultFileCategory('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'DOCUMENT');
});

test('job planning input is validated', () => {
  const base = { sampleId: 1, templateId: 1, engineerId: 7, equipmentIds: [1, 2], plannedStart: today, plannedEnd: today, instructions: null };
  assert.ok(v.createJobSchema.safeParse(base).success);
  const bad = (change: object) => assert.equal(v.createJobSchema.safeParse({ ...base, ...change }).success, false, JSON.stringify(change));
  bad({ plannedEnd: addDays(today, -1), plannedStart: addDays(today, -2) });
  bad({ plannedStart: addDays(today, 5) });
  bad({ plannedEnd: addDays(today, 400) });
  bad({ equipmentIds: [1, 1] });
  bad({ status: 'SUBMITTED' });
});

test('results input refuses duplicate rows and client verdicts', () => {
  const base = { common: {}, rows: [{ label: 'Z1', values: {} }], remarks: null, version: 1 };
  assert.ok(v.resultsSchema.safeParse(base).success);
  assert.equal(v.resultsSchema.safeParse({ ...base, rows: [base.rows[0], { label: 'z1', values: {} }] }).success, false);
  assert.equal(v.resultsSchema.safeParse({ ...base, verdict: 'PASS' }).success, false);
});

test('calendar range is limited', () => {
  assert.ok(v.calendarQuery.safeParse({ from: '2026-11-01', to: '2026-12-12' }).success);
  assert.equal(v.calendarQuery.safeParse({ from: '2026-01-01', to: '2026-12-31' }).success, false);
});

test('test job permissions by role, also on upgrade', () => {
  const codes = (role: string) => ROLES.find((r) => r.code === role)!.permissions.filter((x) => /^(jobs|results)\./.test(x)).sort();
  assert.deepEqual(codes('SUPER_ADMIN'), ['jobs.assign', 'jobs.view', 'results.enter']);
  assert.deepEqual(codes('LAB_MANAGER'), ['jobs.assign', 'jobs.view', 'results.enter']);
  assert.deepEqual(codes('LAB_ENGINEER'), ['jobs.view', 'results.enter']);
  assert.deepEqual(codes('QA_ENGINEER'), ['jobs.view']);
  assert.deepEqual(codes('AUDITOR'), ['jobs.view']);
  assert.deepEqual(codes('DEPT_REQUESTER'), []);
  assert.deepEqual(codes('DEPT_HEAD'), []);
  const added = new Set(PERMISSIONS.filter((x) => x.module === 'Test Jobs').map((x) => x.code));
  assert.deepEqual(grantsToApply('LAB_ENGINEER', ROLES[2].permissions, false, added).sort(), ['jobs.view', 'results.enter']);
});
