import test from 'node:test';
import assert from 'node:assert/strict';
import { dutyConflict, ReportFacts, reportActions, submitBlockers } from '../src/modules/reports/reports.policy';
import { issuedState } from '../src/modules/reports/issued.policy';
import { signSchema } from '../src/modules/reports/reports.validation';
import { renderBody, renderHeader } from '../src/modules/reports/digital/report-html';
import { grantsToApply, ROLES } from '../src/config/permissions';
import { sampleData, sampleOptions } from './digital-report.fixture';

const permissionsOf = (code: string) => ROLES.find((r) => r.code === code)!.permissions as string[];
const user = (id: number, role: string) => ({ id, permissions: permissionsOf(role) });
const engineer = user(10, 'LAB_ENGINEER');
const manager = user(30, 'LAB_MANAGER');
const admin = user(1, 'SUPER_ADMIN');

const report = (over: Partial<ReportFacts> = {}): ReportFacts => ({
  status: 'UNDER_REVIEW', source: 'DIGITAL', engineerId: 10, createdBy: 10, currentVersion: 1, everSubmitted: true,
  reviewedBy: null, preparerIds: [10], ...over,
});
const can = (r: ReportFacts, actor: { id: number; permissions: string[] }) =>
  (['approve', 'issue', 'revise'] as const).filter((a) => reportActions(r, actor)[a]);

test('the steps follow in order: approve, issue, revise', () => {
  assert.deepEqual(can(report(), manager), ['approve']);
  assert.deepEqual(can(report({ status: 'APPROVED' }), manager), ['issue']);
  assert.deepEqual(can(report({ status: 'ISSUED' }), manager), ['revise']);
  for (const status of ['DRAFT', 'REVISED', 'CANCELLED']) assert.deepEqual(can(report({ status }), admin), []);
  assert.deepEqual(can(report(), engineer), []);
});

test('the engineer submits the report and nobody approves their own work', () => {
  assert.equal(reportActions(report({ status: 'DRAFT' }), engineer).submit, true);
  assert.equal(dutyConflict(report({ createdBy: 30 }), 30), 'PREPARER');
  assert.equal(dutyConflict(report({ preparerIds: [10, 1] }), 1), 'PREPARER');
  assert.deepEqual(can(report({ preparerIds: [1] }), admin), []);
  assert.equal(dutyConflict(report(), 30), null);
});

test('only a draft or a report under revision can be changed or deleted', () => {
  const revised = reportActions(report({ status: 'REVISED' }), manager);
  assert.deepEqual([revised.edit, revised.generate, revised.submit, revised.remove], [true, true, true, false]);
  for (const status of ['UNDER_REVIEW', 'APPROVED', 'ISSUED', 'CANCELLED']) {
    const a = reportActions(report({ status }), manager);
    assert.deepEqual([a.edit, a.upload, a.generate, a.submit, a.remove], [false, false, false, false, false]);
  }
});

test('returning and cancelling depend on the step', () => {
  assert.equal(reportActions(report(), manager).returnToDraft, true);
  assert.equal(reportActions(report(), engineer).returnToDraft, false);
  assert.equal(reportActions(report({ status: 'APPROVED' }), manager).returnToDraft, true);
  assert.equal(reportActions(report({ status: 'ISSUED' }), manager).returnToDraft, false);
  assert.equal(reportActions(report({ status: 'ISSUED' }), manager).cancel, true);
  assert.equal(reportActions(report({ status: 'CANCELLED' }), manager).cancel, false);
});

test('a revision of an issued report needs a new file revision', () => {
  const base = { source: 'MANUAL', currentVersion: 2, conclusion: 'PASS', remarks: null, jobs: [], issuedVersionNo: 2 };
  assert.match(submitBlockers(base)[0], /Upload a new revision/);
  assert.deepEqual(submitBlockers({ ...base, currentVersion: 3 }), []);
  assert.match(submitBlockers({ ...base, source: 'DIGITAL', jobs: [{ jobNumber: 'a', status: 'SUBMITTED', verdict: 'PASS' }] })[0], /Generate a new revision/);
});

test('only the issued PDF carries signatures and no watermark', () => {
  const draft = renderBody(sampleData(), sampleOptions());
  assert.ok(draft.includes('NOT APPROVED') && draft.includes('Pending'));
  const sign = (name: string) => ({ name, role: 'Role', date: '2026-12-02' });
  const options = { ...sampleOptions(), issue: {
    issueNo: 2, date: '2026-12-03', reviewer: sign('Reviewer <x>'), approver: sign('Approver'),
    revision: { reason: 'Corrected <b>value</b>', replacesDate: '2026-12-01' },
  } };
  const html = renderBody(sampleData(), options);
  assert.ok(!html.includes('NOT APPROVED') && !html.includes('Pending'));
  assert.ok(html.includes('Reviewer &lt;x&gt;') && html.includes('Corrected &lt;b&gt;') && html.includes('replaces issue 1 dated 01-12-2026'));
  assert.ok(renderHeader(sampleData(), options).includes('Date of issue of Report:- 03-12-2026'));
});

test('departments learn whether the issued copy is still current', () => {
  assert.equal(issuedState('ISSUED'), 'CURRENT');
  for (const s of ['REVISED', 'UNDER_REVIEW', 'APPROVED']) assert.equal(issuedState(s), 'UNDER_REVISION');
  assert.equal(issuedState('CANCELLED'), 'WITHDRAWN');
});

test('department roles see issued reports only, and new permissions reach existing roles', () => {
  for (const role of ['DEPT_REQUESTER', 'DEPT_HEAD']) {
    assert.ok(permissionsOf(role).includes('reports.view_issued') && !permissionsOf(role).includes('reports.view'));
  }
  const added = new Set(['reports.approve', 'reports.issue', 'reports.view_issued']);
  assert.deepEqual(grantsToApply('LAB_MANAGER', permissionsOf('LAB_MANAGER'), false, added), ['reports.approve', 'reports.issue']);
  assert.deepEqual(grantsToApply('AUDITOR', permissionsOf('AUDITOR'), false, added), []);
  assert.equal(signSchema.parse({ version: 1 }).comment, '');
});
