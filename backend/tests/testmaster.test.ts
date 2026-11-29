import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as v from '../src/modules/testmaster/testmaster.validation';
import { checkParameters, evaluate } from '../src/modules/testmaster/evaluation';
import { ROLES, grantsToApply } from '../src/config/permissions';
import { SEED_METHODS, SEED_STANDARDS, SEED_TEMPLATES, SEED_TYPES } from '../prisma/test-master-seed';

const template = (code: string) => SEED_TEMPLATES.find((t) => t.code === code)!;
/** The API shape of a seed template, without the fields the server adds. */
const input = (t: (typeof SEED_TEMPLATES)[number]) => ({
  code: t.code, name: t.name, methodId: 1, layout: t.layout, procedureText: t.procedureText, acceptanceCriteria: '',
  rowHeading: t.rowHeading, defaultRows: t.defaultRows, parameters: t.parameters,
});

test('every seed template passes the same validation as the screen', () => {
  for (const t of SEED_TEMPLATES) {
    const parsed = v.createTemplateSchema.safeParse(input(t));
    assert.ok(parsed.success, `${t.code}: ${!parsed.success && JSON.stringify(parsed.error.issues)}`);
    assert.deepEqual(checkParameters(t.parameters), [], t.code);
  }
});

test('seed references exist and codes are unique', () => {
  const unique = (codes: string[]) => assert.equal(new Set(codes).size, codes.length);
  unique(SEED_TEMPLATES.map((t) => t.code));
  unique(SEED_METHODS.map((m) => m[0]));
  for (const [, , type, standard] of SEED_METHODS) {
    assert.ok(SEED_TYPES.some((t) => t[0] === type));
    if (standard) assert.ok(SEED_STANDARDS.some((s) => s[0] === standard));
  }
  for (const t of SEED_TEMPLATES) assert.ok(SEED_METHODS.some((m) => m[0] === t.method), t.code);
});

test('seed cable template judges corrected resistance', () => {
  const run = (measured: string) => evaluate(template('CBL-ELEC-2.5').parameters, {
    common: { ambient: { value: '27' } },
    rows: [{ label: 'Red', values: { high_voltage: { verdict: 'PASS' }, r_measured: { value: measured } } }],
  });
  assert.equal(run('760').verdict, 'PASS');
  assert.equal(run('790').verdict, 'FAIL');
});

test('template input is strict and reports the parameter that is wrong', () => {
  const base = input(template('PWR-VI'));
  assert.equal(v.createTemplateSchema.safeParse({ ...base, status: 'ACTIVE' }).success, false);
  assert.equal(v.createTemplateSchema.safeParse({ ...base, defaultRows: ['R', 'r'] }).success, false);
  const bad = { ...base, parameters: base.parameters.map((p, i) => (i === 2 ? { ...p, formula: 'process.exit()' } : p)) };
  const r = v.createTemplateSchema.safeParse(bad);
  assert.ok(!r.success);
  assert.deepEqual(r.error.issues[0].path, ['parameters', 2, 'formula']);
  const first = base.parameters[0];
  for (const wrong of [{ key: 'Min Value' }, { key: 'max' }, { min: 1.0000001 }, { min: 1e13 }, { decimals: 9 }]) {
    assert.equal(v.parameterSchema.safeParse({ ...first, ...wrong }).success, false, JSON.stringify(wrong));
  }
});

test('try-out input is limited', () => {
  assert.ok(v.evaluateSchema.safeParse({ common: {}, rows: [{ label: '1', values: { a: { value: '1' } } }] }).success);
  const rows = Array.from({ length: 201 }, (_, i) => ({ label: String(i), values: {} }));
  assert.equal(v.evaluateSchema.safeParse({ common: {}, rows }).success, false);
  assert.equal(v.evaluateSchema.safeParse({ common: { __proto: { value: '1' } }, rows: [] }).success, false);
});

test('standards: only customer standards have a customer', () => {
  const s = { code: 'CS-1', body: 'IEC', title: 'Title', edition: '', customerId: 3, status: 'ACTIVE' };
  assert.equal(v.standardSchema.safeParse(s).success, false);
  assert.ok(v.standardSchema.safeParse({ ...s, body: 'CUSTOMER' }).success);
});

test('test master permissions by role', () => {
  const has = (role: string, code: string) => (ROLES.find((r) => r.code === role)!.permissions as string[]).includes(code);
  for (const role of ['SUPER_ADMIN', 'LAB_MANAGER', 'LAB_ENGINEER', 'QA_ENGINEER', 'AUDITOR']) assert.ok(has(role, 'testmaster.view'), role);
  for (const r of ROLES) assert.equal(has(r.code, 'testmaster.manage'), ['SUPER_ADMIN', 'LAB_MANAGER'].includes(r.code), r.code);
  for (const role of ['DEPT_HEAD', 'DEPT_REQUESTER']) assert.equal(has(role, 'testmaster.view'), false);
  const added = new Set(['testmaster.view', 'testmaster.manage']);
  const manager = ROLES.find((r) => r.code === 'LAB_MANAGER')!;
  assert.deepEqual(grantsToApply(manager.code, manager.permissions, false, added), ['testmaster.view', 'testmaster.manage']);
});
