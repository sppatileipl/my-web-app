import test from 'node:test';
import assert from 'node:assert/strict';
import { formatReportNumber, REPORT_EXTENSIONS, reportActions, submitBlockers } from '../src/modules/reports/reports.policy';
import { createReportSchema, revisionSchema, updateReportSchema } from '../src/modules/reports/reports.validation';
import { grantsToApply, ROLES } from '../src/config/permissions';

const permissionsOf = (code: string) => [...ROLES.find((r) => r.code === code)!.permissions] as string[];
const actor = (id: number, role: string) => ({ id, permissions: permissionsOf(role) });
const facts = (over = {}) => ({ status: 'DRAFT', engineerId: 5, createdBy: 5, currentVersion: 1, everSubmitted: false, ...over });
const job = (verdict: string | null, status = 'SUBMITTED') => ({ jobNumber: 'TJ-2026-0001', status, verdict });
const draft = (over = {}) => ({ currentVersion: 1, conclusion: 'PASS' as string | null, remarks: null as string | null, jobs: [] as ReturnType<typeof job>[], ...over });

test('report numbers are padded', () => {
  assert.equal(formatReportNumber(2026, 7), 'TR-2026-0007');
});

test('only the draft can be edited, uploaded to and submitted', () => {
  const own = reportActions(facts(), actor(5, 'LAB_ENGINEER'));
  assert.deepEqual([own.edit, own.upload, own.submit, own.cancel, own.remove], [true, true, true, false, false]);
  assert.equal(reportActions(facts({ currentVersion: 0 }), actor(5, 'LAB_ENGINEER')).submit, false);
  // REVISED is editable from Phase 8A (see approval.test.ts).
  for (const status of ['UNDER_REVIEW', 'APPROVED', 'ISSUED', 'CANCELLED']) {
    const a = reportActions(facts({ status }), actor(1, 'LAB_MANAGER'));
    assert.deepEqual([a.edit, a.upload, a.submit, a.remove], [false, false, false, false], status);
  }
});

test('engineers change only their own reports', () => {
  assert.equal(reportActions(facts(), actor(6, 'LAB_ENGINEER')).edit, false);
  assert.equal(reportActions(facts({ createdBy: 6 }), actor(6, 'LAB_ENGINEER')).edit, true);
  assert.equal(reportActions(facts(), actor(1, 'LAB_MANAGER')).edit, true);
});

test('only the approver returns a submitted report; auditor is read only', () => {
  const manager = reportActions(facts({ status: 'UNDER_REVIEW' }), actor(1, 'LAB_MANAGER'));
  assert.deepEqual([manager.returnToDraft, manager.edit], [true, false]);
  assert.equal(reportActions(facts({ status: 'UNDER_REVIEW' }), actor(5, 'LAB_ENGINEER')).returnToDraft, false);
  assert.ok(Object.values(reportActions(facts({ status: 'UNDER_REVIEW' }), actor(10, 'AUDITOR'))).every((x) => !x));
  assert.ok(!permissionsOf('DEPT_HEAD').includes('reports.view'));
});

test('a report that was once submitted cannot be deleted', () => {
  assert.equal(reportActions(facts(), actor(1, 'LAB_MANAGER')).remove, true);
  assert.equal(reportActions(facts({ everSubmitted: true }), actor(1, 'LAB_MANAGER')).remove, false);
});

test('submission needs a file and a conclusion', () => {
  assert.equal(submitBlockers(draft()).length, 0);
  assert.equal(submitBlockers(draft({ currentVersion: 0, conclusion: null })).length, 2);
});

test('a failed test blocks a Pass or Not applicable conclusion', () => {
  for (const conclusion of ['PASS', 'NA']) {
    assert.match(submitBlockers(draft({ conclusion, remarks: 'x', jobs: [job('FAIL')] }))[0], /cannot be Pass/);
  }
  assert.equal(submitBlockers(draft({ conclusion: 'FAIL', remarks: 'Endurance failed', jobs: [job('FAIL')] })).length, 0);
});

test('unfinished jobs block submission', () => {
  assert.match(submitBlockers(draft({ jobs: [job(null, 'IN_PROGRESS')] }))[0], /not submitted/);
});

test('failure and observation need remarks', () => {
  assert.equal(submitBlockers(draft({ conclusion: 'FAIL' })).length, 1);
  assert.equal(submitBlockers(draft({ conclusion: 'OBSERVATION' })).length, 1);
  assert.equal(submitBlockers(draft({ jobs: [job('OBSERVATION')] })).length, 1);
  assert.equal(submitBlockers(draft({ remarks: 'Explained', jobs: [job('OBSERVATION')] })).length, 0);
});

const valid = {
  sampleId: 1, engineerId: 2, title: 'Type test of switch', labReference: ' 26K-05 ', ulrNumber: '',
  reportDate: '2026-01-15', conclusion: null, remarks: null, jobIds: [1, 2], equipmentIds: [],
};

test('report input is trimmed and checked', () => {
  const parsed = createReportSchema.parse(valid);
  assert.equal(parsed.labReference, '26K-05');
  assert.equal(parsed.ulrNumber, null);
  assert.equal(createReportSchema.safeParse({ ...valid, reportDate: '2999-01-01' }).success, false);
  assert.equal(createReportSchema.safeParse({ ...valid, jobIds: [1, 1] }).success, false);
  assert.equal(createReportSchema.safeParse({ ...valid, status: 'ISSUED' }).success, false);
  // The sample of a report cannot be changed.
  assert.equal(updateReportSchema.safeParse({ ...valid, version: 1 }).success, false);
});

test('revision fields and file types', () => {
  assert.deepEqual(revisionSchema.parse({ version: '3' }), { version: 3, changeNote: '' });
  assert.equal(revisionSchema.safeParse({ changeNote: 'x' }).success, false);
  assert.ok(!REPORT_EXTENSIONS.includes('.csv') && REPORT_EXTENSIONS.includes('.docx'));
});

test('upgrade grants only the new report permissions to existing roles', () => {
  const added = new Set(['reports.view', 'reports.prepare', 'reports.manage_all']);
  assert.deepEqual(grantsToApply('LAB_ENGINEER', permissionsOf('LAB_ENGINEER'), false, added), ['reports.view', 'reports.prepare']);
});
