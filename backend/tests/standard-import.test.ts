import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bodyFromNumber, ExistingStandard, ImportFileError, MAX_STANDARD_ROWS, planStandards, readStandards, standardTotals,
} from '../src/modules/testmaster/standard-import.rules';
import { standardCommitQuery, standardImportQuery } from '../src/modules/testmaster/testmaster.validation';
import { PERMISSIONS, ROLES, SUPER_ADMIN } from '../src/config/permissions';

const csv = (...lines: string[]) => Buffer.from(lines.join('\r\n'), 'utf8');

test('the body comes from the start of the number', () => {
  const cases = { 'IEC-60320': 'IEC', 'is 1293': 'IS', 'ISO19642-2': 'ISO', 'UL-498': 'UL', 'UL/IEC-62368': 'UL',
    'ASTM D638': 'ASTM', 'JSS-52710': 'OTHER', 'EN-175301-803': 'OTHER', 'CSA,C22.2 No. 8-13/ UL 1283': 'OTHER', ULTRA: 'OTHER' };
  for (const [number, body] of Object.entries(cases)) assert.equal(bodyFromNumber(number), body, number);
});

test('reads a simple reference standard list', () => {
  const rows = readStandards(csv('﻿Sr.no,Reference standard', '1,IEC-60320', '2,"CSA,C22.2 No. 8-13/ UL 1283"', '3,IEC-60884 & IS-1293'));
  const plan = planStandards(rows, [], [], 'skip');
  assert.deepEqual(plan.map((r) => [r.action, r.create!.code, r.create!.body, r.create!.title]), [
    ['CREATE', 'IEC-60320', 'IEC', 'IEC-60320'],
    ['CREATE', 'CSA,C22.2 No. 8-13/ UL 1283', 'OTHER', 'CSA,C22.2 No. 8-13/ UL 1283'],
    ['CREATE', 'IEC-60884 & IS-1293', 'IEC', 'IEC-60884 & IS-1293'],
  ]);
  assert.equal(standardTotals(plan).nameFromCode, 3);
});

test('rows of one number are combined when they agree', () => {
  const [same] = readStandards(csv('standard_number,title,edition', 'IEC 60529,IP code,', 'iec  60529,,2013'));
  assert.deepEqual([same.rowNumbers, same.title, same.edition, same.errors], [[2, 3], 'IP code', '2013', []]);
  const [different] = readStandards(csv('standard_number,title', 'IEC 1,First title', 'IEC 1,Second title'));
  assert.deepEqual(different.errors.map((e) => e.column), ['title']);
});

test('reports wrong values once for each column', () => {
  const rows = readStandards(csv('standard_number,body,title,edition,status',
    ',IEC,No number,,', 'A1,BIS,,,', 'A2,,x,,', `A3,,,${'9'.repeat(41)},`, 'A4,,,,old', `${'Z'.repeat(61)},,,,`));
  assert.deepEqual(rows.map((r) => r.errors.map((e) => e.column)),
    [['standard_number'], ['body'], ['title'], ['edition'], ['status'], ['standard_number']]);
});

test('rejects files that cannot be understood', () => {
  const bad = (...lines: string[]) => assert.throws(() => readStandards(csv(...lines)), ImportFileError);
  bad('title', 'x');
  bad('standard_number,price', 'IEC 1,2');
  bad('standard_number,reference_standard', 'IEC 1,IEC 1');
  bad('standard_number');
  bad('standard_number', ...Array.from({ length: MAX_STANDARD_ROWS + 1 }, (_, i) => `IEC ${i}`));
});

const saved: ExistingStandard[] = [
  { id: 3, code: 'IEC 60529', body: 'IEC', title: 'IP code', edition: '2013', customerId: null, status: 'ACTIVE' },
  { id: 4, code: 'ACME-1', body: 'CUSTOMER', title: 'Acme rule', edition: null, customerId: 9, status: 'ACTIVE' },
];

test('saved standards are kept unless updating is asked for', () => {
  const rows = readStandards(csv('standard_number,title,edition', 'iec 60529,New title,', 'IEC 99,,'));
  assert.deepEqual(planStandards(rows, saved, [], 'skip').map((r) => r.action), ['SKIP', 'CREATE']);
  const [updated] = planStandards(rows, saved, [], 'update');
  assert.equal(updated.action, 'UPDATE');
  assert.equal(updated.existingId, 3);
  assert.deepEqual(updated.changes, { title: 'New title' });
});

test('an update without a body does not replace the saved body', () => {
  const [row] = planStandards(readStandards(csv('standard_number', 'ACME-1')), saved, [], 'update');
  assert.equal(row.action, 'SKIP');
});

test('customer standards need a known customer and body CUSTOMER', () => {
  const rows = readStandards(csv('standard_number,body,customer_code', 'C-1,,acme', 'C-2,IEC,ACME', 'C-3,,NOBODY'));
  const plan = planStandards(rows, [], [{ id: 9, code: 'ACME' }], 'skip');
  assert.deepEqual(plan.map((r) => r.action), ['CREATE', 'ERROR', 'ERROR']);
  assert.deepEqual([plan[0].create!.body, plan[0].create!.customerId], ['CUSTOMER', 9]);
  const [changed] = planStandards(readStandards(csv('standard_number,body', 'ACME-1,OTHER')), saved, [], 'update');
  assert.deepEqual(changed.changes, { body: 'OTHER', customerId: null });
  // Planning twice from the same rows gives the same result.
  assert.deepEqual(planStandards(rows, [], [], 'skip')[2].errors.length, 1);
  assert.equal(rows[2].errors.length, 0);
});

test('queries are checked and only the Super Admin receives the permission', () => {
  assert.equal(standardImportQuery.parse({}).mode, 'skip');
  assert.equal(standardCommitQuery.safeParse({ mode: 'update' }).success, false);
  assert.ok(PERMISSIONS.some((p) => p.code === 'testmaster.import'));
  const holders = ROLES.filter((r) => (r.permissions as readonly string[]).includes('testmaster.import')).map((r) => r.code);
  assert.deepEqual(holders, [SUPER_ADMIN]);
});
