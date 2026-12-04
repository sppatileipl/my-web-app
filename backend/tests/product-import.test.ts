import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ExistingProduct, ImportFileError, MAX_PRODUCT_ROWS, planImport, readProducts, totalsOf,
} from '../src/modules/masters/product-import.rules';
import { createProductSchema, productCommitQuery, productImportQuery } from '../src/modules/masters/masters.validation';
import { PERMISSIONS, ROLES, SUPER_ADMIN } from '../src/config/permissions';

const csv = (...lines: string[]) => Buffer.from(lines.join('\r\n'), 'utf8');

test('reads the template columns', () => {
  const [row] = readProducts(csv('product_code,product_name,category,status', 'abc-1, Appliance  inlet ,IEC-60320,inactive'));
  assert.deepEqual(
    { code: row.code, name: row.name, category: row.category, status: row.status, errors: row.errors },
    { code: 'ABC-1', name: 'Appliance inlet', category: 'IEC-60320', status: 'INACTIVE', errors: [] },
  );
});

test('accepts the headings of a reference standard list and ignores Sr.no and Remark', () => {
  const rows = readProducts(csv('﻿Reference standard,Sr.no,Product code,Remark', 'IEC-60309,1,1342,x', '"CSA,C22.2",2,MC-2/1.5 MT.-NP,'));
  assert.deepEqual(rows.map((r) => [r.code, r.category, r.errors.length]), [['1342', 'IEC-60309', 0], ['MC-2/1.5 MT.-NP', 'CSA,C22.2', 0]]);
});

test('a repeated code becomes one product with both categories', () => {
  const rows = readProducts(csv('product_code,category', 'EMO-1,IEC-60320', 'emo-1,UL-498', 'EMO-1,ul-498'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].category, 'IEC-60320; UL-498');
  assert.deepEqual(rows[0].rowNumbers, [2, 3, 4]);
  assert.deepEqual(rows[0].errors, []);
});

test('reports different names for one code, long categories, bad codes and bad status', () => {
  const rows = readProducts(csv('product_code,name,category,status',
    'A-1,One,,', 'A-1,Two,,', `B-1,,${'x'.repeat(50)},`, `B-1,,${'y'.repeat(50)},`, 'bad?code,,,', ',No code,,', 'C-1,,,maybe'));
  const columns = rows.map((r) => r.errors.map((e) => e.column));
  assert.deepEqual(columns, [['name'], ['category'], ['product_code'], ['product_code'], ['status']]);
});

test('rejects files that cannot be understood', () => {
  const bad = (...lines: string[]) => assert.throws(() => readProducts(csv(...lines)), ImportFileError);
  bad('name', 'x');
  bad('product_code,price', 'A-1,2');
  bad('product_code,code', 'A-1,A-1');
  bad('product_code,constructor', 'A-1,2');
  bad('product_code');
  bad('product_code', ...Array.from({ length: MAX_PRODUCT_ROWS + 1 }, (_, i) => `P-${i}`));
  assert.throws(() => readProducts(Buffer.from([0x63, 0x6f, 0x64, 0x65, 0x0a, 0xff])), ImportFileError);
});

const saved: ExistingProduct[] = [{ id: 7, code: 'a-1', name: 'Old name', category: 'IEC', status: 'ACTIVE' }];

test('existing codes are kept unless updating is asked for', () => {
  const rows = readProducts(csv('product_code,name', 'A-1,New name', 'B-2,'));
  const kept = planImport(rows, saved, 'skip');
  assert.deepEqual(kept.map((r) => r.action), ['SKIP', 'CREATE']);
  assert.deepEqual(totalsOf(kept), { fileRows: 2, records: 2, create: 1, update: 0, skip: 1, invalid: 0, combined: 0, nameFromCode: 1 });
  const updated = planImport(rows, saved, 'update')[0];
  assert.equal(updated.action, 'UPDATE');
  assert.equal(updated.existingId, 7);
  assert.deepEqual(updated.changes, { name: 'New name' });
});

test('an empty cell never clears a saved value, and no difference means no update', () => {
  const [row] = planImport(readProducts(csv('product_code,name,category,status', 'A-1,Old name,,')), saved, 'update');
  assert.equal(row.action, 'SKIP');
  assert.deepEqual(row.changes, {});
});

test('product codes may contain spaces; queries are checked', () => {
  assert.equal(createProductSchema.parse({ code: ' mce-6/1-mt.-  np ', name: 'Cable' }).code, 'MCE-6/1-MT.- NP');
  assert.equal(createProductSchema.safeParse({ code: 'a\u0000b', name: 'Cable' }).success, false);
  assert.equal(productImportQuery.parse({}).mode, 'skip');
  assert.equal(productImportQuery.safeParse({ mode: 'replace' }).success, false);
  assert.equal(productCommitQuery.safeParse({ mode: 'skip' }).success, false);
});

test('only the Super Admin receives the import permission', () => {
  assert.ok(PERMISSIONS.some((p) => p.code === 'masters.import'));
  const holders = ROLES.filter((r) => (r.permissions as readonly string[]).includes('masters.import')).map((r) => r.code);
  assert.deepEqual(holders.filter((c) => c !== SUPER_ADMIN), []);
});
