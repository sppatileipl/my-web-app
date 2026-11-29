import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/modules/requests/requests.policy';
import { decodeFileName, FILE_TYPES, safeFileName } from '../src/modules/requests/file-rules';
import { actionSchema, createRequestSchema, requestListQuery } from '../src/modules/requests/requests.validation';
import { ROLES, grantsToApply } from '../src/config/permissions';

const actor = (id: number, role: string, departmentId: number | null): p.Actor => ({
  id, roleCode: role, departmentId, permissions: [...ROLES.find((r) => r.code === role)!.permissions],
});
const requester = actor(1, 'DEPT_REQUESTER', 10);
const colleague = actor(2, 'DEPT_REQUESTER', 10);
const head = actor(3, 'DEPT_HEAD', 10);
const otherHead = actor(4, 'DEPT_HEAD', 20);
const admin = actor(5, 'SUPER_ADMIN', 99);
const engineer = actor(6, 'LAB_ENGINEER', 99);
const auditor = actor(7, 'AUDITOR', 99);
const req = (status: string) => ({ status, requesterId: 1, departmentId: 10 });

test('who can see a request', () => {
  assert.equal(p.canView(requester, req('DRAFT')), true);
  for (const a of [head, engineer, auditor, colleague]) assert.equal(p.canView(a, req('DRAFT')), false);
  assert.equal(p.canView(admin, req('DRAFT')), true);
  for (const a of [head, engineer, auditor]) assert.equal(p.canView(a, req('PENDING_APPROVAL')), true);
  assert.equal(p.canView(colleague, req('PENDING_APPROVAL')), false);
  assert.equal(p.canView(otherHead, req('PENDING_APPROVAL')), false);
});

test('approval is limited to another approver of the same department', () => {
  assert.equal(p.canDecide(head, req('PENDING_APPROVAL')), true);
  assert.equal(p.canDecide(admin, req('PENDING_APPROVAL')), true);
  for (const a of [otherHead, requester, engineer, auditor]) assert.equal(p.canDecide(a, req('PENDING_APPROVAL')), false);
  assert.equal(p.canDecide(head, { ...req('PENDING_APPROVAL'), requesterId: head.id }), false);
  assert.equal(p.canDecide(admin, { ...req('PENDING_APPROVAL'), requesterId: admin.id }), false);
  assert.equal(p.canDecide(head, req('SUBMITTED_TO_LAB')), false);
});

test('workflow actions by status', () => {
  assert.deepEqual(p.allowedActions(requester, req('DRAFT')), ['submit', 'cancel']);
  assert.deepEqual(p.allowedActions(requester, req('SENT_BACK')), ['submit', 'cancel']);
  assert.deepEqual(p.allowedActions(requester, req('PENDING_APPROVAL')), ['cancel']);
  assert.deepEqual(p.allowedActions(head, req('PENDING_APPROVAL')), ['approve', 'reject', 'send_back']);
  for (const s of ['REJECTED', 'CANCELLED']) assert.deepEqual(p.allowedActions(requester, req(s)), []);
  assert.deepEqual(p.allowedActions(auditor, req('PENDING_APPROVAL')), []);
  assert.deepEqual(p.allowedActions({ ...requester, departmentId: 20 }, req('DRAFT')), []);
  assert.equal(p.nextStatus('submit', true), 'PENDING_APPROVAL');
  assert.equal(p.nextStatus('submit', false), 'SUBMITTED_TO_LAB');
});

test('request numbers and India date', () => {
  assert.equal(p.formatRequestNumber(2026, 1), 'TL-2026-0001');
  assert.equal(p.formatRequestNumber(2026, 12345), 'TL-2026-12345');
  assert.equal(p.todayInIndia(new Date('2026-12-31T19:00:00Z')), '2027-01-01');
});

const valid = {
  projectName: 'Relay qualification', customerId: null, productId: 1, sampleDescription: 'Relay 24 V',
  sampleQuantity: 5, testsRequired: 'Insulation resistance', priority: 'NORMAL', requiredDate: '2027-01-15', remarks: null,
};

test('request validation', () => {
  assert.equal(createRequestSchema.safeParse(valid).success, true);
  for (const bad of [{ requiredDate: '2027-02-30' }, { sampleQuantity: 0 }, { sampleQuantity: 1.5 }, { status: 'SUBMITTED_TO_LAB' }]) {
    assert.equal(createRequestSchema.safeParse({ ...valid, ...bad }).success, false, JSON.stringify(bad));
  }
  assert.equal(actionSchema.safeParse({ action: 'reject', version: 1 }).success, false);
  assert.equal(actionSchema.safeParse({ action: 'approve', version: 1 }).success, true);
  assert.equal(requestListQuery.safeParse({ sortBy: 'requesterId' }).success, false);
});

test('upload content and file name rules', () => {
  assert.equal(FILE_TYPES.pdf.matches(Buffer.from('%PDF-1.7')), true);
  assert.equal(FILE_TYPES.pdf.matches(Buffer.from('<html>')), false);
  assert.equal(FILE_TYPES.csv.matches(Buffer.from([65, 0, 66])), false);
  assert.equal(FILE_TYPES.exe, undefined);
  assert.equal(safeFileName('..\\..\\etc/pass?wd.pdf'), 'pass_wd.pdf');
  assert.equal(decodeFileName(Buffer.from('अहवाल.pdf', 'utf8').toString('latin1')), 'अहवाल.pdf');
  assert.equal(safeFileName('a'.repeat(300) + '.xlsx').length, 200);
});

test('seed upgrade grants only new permissions to existing roles', () => {
  const added = new Set(['requests.create']);
  assert.deepEqual(grantsToApply('DEPT_HEAD', ['users.view', 'requests.create'], false, added), ['requests.create']);
  assert.deepEqual(grantsToApply('DEPT_HEAD', ['users.view'], false, new Set()), []);
  assert.deepEqual(grantsToApply('DEPT_HEAD', ['users.view'], true, new Set()), ['users.view']);
});
