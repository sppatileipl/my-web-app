import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../src/modules/samples/samples.policy';
import { createSampleSchema, sampleActionSchema } from '../src/modules/samples/samples.validation';
import { allowedActions } from '../src/modules/requests/requests.policy';
import { ROLES, PERMISSIONS } from '../src/config/permissions';

const grants = (code: string) => ROLES.find((r) => r.code === code)!.permissions as string[];

test('sample lifecycle', () => {
  assert.deepEqual(p.sampleActions('RECEIVED'), ['store', 'hold', 'reject', 'return', 'dispose']);
  assert.deepEqual(p.sampleActions('IN_STORAGE'), ['move', 'hold', 'return', 'dispose']);
  assert.deepEqual(p.sampleActions('REJECTED'), ['return', 'dispose']);
  for (const s of ['RETURNED', 'DISPOSED']) assert.deepEqual(p.sampleActions(s), []);
  assert.equal(p.nextSampleStatus('release', true), 'IN_STORAGE');
  assert.equal(p.nextSampleStatus('release', false), 'RECEIVED');
  assert.equal(p.canDeleteSample('IN_STORAGE'), false);
  assert.equal(p.formatSampleCode(2026, 7), 'SMP-2026-0007');
});

const sample = {
  requestId: 1, description: 'Relay 24 V', quantity: 5, unit: 'Nos', batchNumber: null, serialNumbers: null,
  condition: 'GOOD', conditionNotes: null, receivedAt: '2026-11-01T10:30:00+05:30', receivedFrom: 'Vicky',
  storageLocation: null, retestOfCode: null, retestReason: null,
};

test('sample registration validation', () => {
  assert.equal(createSampleSchema.safeParse(sample).success, true);
  for (const bad of [
    { condition: 'DAMAGED' }, { quantity: 0 }, { receivedAt: '2999-01-01T00:00:00+05:30' }, { receivedAt: '2026-11-01' },
    { retestOfCode: 'SMP-2026-0001' }, { retestOfCode: 'abc', retestReason: 'failed' }, { status: 'DISPOSED' },
  ]) {
    assert.equal(createSampleSchema.safeParse({ ...sample, ...bad }).success, false, JSON.stringify(bad));
  }
  const ok = createSampleSchema.parse({ ...sample, retestOfCode: 'smp-2026-0001', retestReason: 'Failed test' });
  assert.equal(ok.retestOfCode, 'SMP-2026-0001');
});

test('each sample action requires its record fields', () => {
  const check = (v: object) => sampleActionSchema.safeParse({ version: 1, ...v }).success;
  assert.equal(check({ action: 'store' }), false);
  assert.equal(check({ action: 'store', location: 'Rack A1' }), true);
  assert.equal(check({ action: 'return', remarks: 'back' }), false);
  assert.equal(check({ action: 'return', handedTo: 'Vicky' }), true);
  assert.equal(check({ action: 'dispose', method: 'Scrap' }), false);
  assert.equal(check({ action: 'dispose', method: 'Scrap', remarks: 'Destroyed in test' }), true);
  assert.equal(check({ action: 'release' }), true);
});

test('a request with a received sample cannot be cancelled', () => {
  const author = { id: 1, roleCode: 'DEPT_REQUESTER', departmentId: 1, permissions: grants('DEPT_REQUESTER') };
  assert.deepEqual(allowedActions(author, { status: 'SAMPLE_RECEIVED', requesterId: 1, departmentId: 1 }), []);
});

test('sample permissions by role', () => {
  assert.ok(grants('LAB_ENGINEER').includes('samples.manage'));
  for (const r of ['QA_ENGINEER', 'DEPT_REQUESTER', 'DEPT_HEAD', 'AUDITOR']) {
    assert.ok(grants(r).includes('samples.view'), r);
    assert.equal(grants(r).includes('samples.manage'), false, r);
  }
  assert.equal(PERMISSIONS.filter((x) => x.code.startsWith('samples.')).length, 3);
});
