import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordSchema } from '../src/lib/password-policy';
import { canManageRole, departmentScope, inScope } from '../src/modules/users/users.policy';
import { redact } from '../src/modules/audit/redact';
import { ROLES, PERMISSIONS } from '../src/config/permissions';

const grants = (code: string) => ROLES.find((r) => r.code === code)!.permissions as string[];

test('password policy', () => {
  assert.ok(passwordSchema.safeParse('Str0ng!Passw').success);
  for (const bad of ['Sh0rt!a', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoNumbers!!!!', 'NoSpecial12345', 'Aa1!' + 'x'.repeat(80)]) {
    assert.equal(passwordSchema.safeParse(bad).success, false, bad);
  }
});

test('department scoping', () => {
  const head = { id: 1, roleCode: 'DEPT_HEAD', departmentId: 3, permissions: grants('DEPT_HEAD') };
  assert.equal(departmentScope(head), 3);
  assert.equal(departmentScope({ ...head, departmentId: null }), -1);
  assert.equal(inScope(head, 3), true);
  assert.equal(inScope(head, 4), false);
  assert.equal(inScope(head, null), false);
  assert.equal(departmentScope({ ...head, permissions: grants('AUDITOR') }), undefined);
});

test('no privilege escalation', () => {
  const delegated = { id: 2, roleCode: 'LAB_MANAGER', departmentId: 1, permissions: [...grants('LAB_MANAGER'), 'users.manage'] };
  assert.equal(canManageRole(delegated, 'SUPER_ADMIN', []), false);
  assert.equal(canManageRole(delegated, 'AUDITOR', grants('AUDITOR')), false); // has roles.view
  assert.equal(canManageRole(delegated, 'LAB_ENGINEER', grants('LAB_ENGINEER')), true);
  assert.equal(canManageRole({ ...delegated, roleCode: 'SUPER_ADMIN' }, 'SUPER_ADMIN', grants('SUPER_ADMIN')), true);
});

test('audit redaction removes secrets and handles bigint', () => {
  assert.deepEqual(
    redact({ id: 5n, passwordHash: 'x', nested: { refreshToken: 'y', ok: 1 }, mustChangePassword: true }),
    { id: 5, nested: { ok: 1 }, mustChangePassword: true },
  );
});

test('role seed data is consistent', () => {
  assert.equal(ROLES.length, 7);
  const known = new Set<string>(PERMISSIONS.map((p) => p.code));
  for (const r of ROLES) for (const p of r.permissions) assert.ok(known.has(p), p);
  assert.equal(grants('AUDITOR').some((p) => p.endsWith('.manage')), false);
});
