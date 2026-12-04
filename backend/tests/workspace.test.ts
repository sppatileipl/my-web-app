import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalDepartment, ownRequestDepartment, searchKinds, workKeys } from '../src/modules/workspace/workspace.policy';
import { searchQuery } from '../src/modules/workspace/workspace.validation';
import { ROLES } from '../src/config/permissions';

const actor = (roleCode: string, departmentId: number | null = 3) => ({
  id: 7, roleCode, departmentId, permissions: [...ROLES.find((r) => r.code === roleCode)!.permissions] as string[],
});

test('the search text is trimmed and limited', () => {
  assert.equal(searchQuery.parse({ q: '  TL-2026  ' }).q, 'TL-2026');
  for (const q of ['', ' a ', 'x'.repeat(61), undefined, ['ab', 'cd']]) {
    assert.equal(searchQuery.safeParse({ q }).success, false);
  }
});

test('departments search only requests, samples and issued reports', () => {
  for (const role of ['DEPT_REQUESTER', 'DEPT_HEAD']) {
    assert.deepEqual(searchKinds(actor(role)), ['requests', 'samples', 'issuedReports']);
  }
});

test('laboratory roles search laboratory records, without duplicate report results', () => {
  assert.deepEqual(searchKinds(actor('LAB_ENGINEER')), ['requests', 'samples', 'jobs', 'reports', 'equipment']);
  assert.deepEqual(searchKinds(actor('SUPER_ADMIN')), ['requests', 'samples', 'jobs', 'reports', 'equipment']);
});

test('a user without view permissions can search nothing', () => {
  assert.deepEqual(searchKinds({ id: 1, roleCode: 'CUSTOM', departmentId: null, permissions: [] }), []);
});

test('each role gets the work lists of its duties', () => {
  assert.deepEqual(workKeys(actor('DEPT_REQUESTER')), ['requestsSentBack', 'requestDrafts']);
  assert.deepEqual(workKeys(actor('DEPT_HEAD')), ['requestsToApprove', 'requestsSentBack', 'requestDrafts']);
  assert.deepEqual(workKeys(actor('LAB_ENGINEER')), [
    'samplesToReceive', 'myJobs', 'testsWithoutReport', 'reportsToPrepare', 'calibrationDue', 'maintenanceDue']);
  assert.deepEqual(workKeys(actor('AUDITOR')), []);
  assert.ok(['samplesToSchedule', 'reportsToApprove', 'reportsToIssue'].every(
    (k) => (workKeys(actor('LAB_MANAGER')) as string[]).includes(k)));
});

test('a work list is hidden when its records could not be opened', () => {
  const a = { id: 1, roleCode: 'CUSTOM', departmentId: 1, permissions: ['reports.approve', 'results.enter', 'requests.approve'] };
  assert.deepEqual(workKeys(a), []);
});

test('department limits apply to approvals and own drafts', () => {
  assert.equal(approvalDepartment(actor('DEPT_HEAD')), 3);
  assert.equal(approvalDepartment(actor('SUPER_ADMIN', null)), null);
  assert.equal(approvalDepartment(actor('DEPT_HEAD', null)), -1);
  assert.equal(ownRequestDepartment(actor('DEPT_REQUESTER')), 3);
  assert.equal(ownRequestDepartment(actor('SUPER_ADMIN', null)), null);
});
