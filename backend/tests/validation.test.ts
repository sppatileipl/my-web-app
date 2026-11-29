import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUserSchema, updateUserSchema, userListQuery } from '../src/modules/users/users.validation';
import { createDepartmentSchema, updateDepartmentSchema } from '../src/modules/departments/departments.validation';
import { loginSchema, changePasswordSchema } from '../src/modules/auth/auth.validation';

const user = { fullName: 'Asha Patil', email: ' Asha@Example.COM ', roleId: 2, password: 'Str0ng!Passw' };

test('user input is normalised and unknown fields are rejected', () => {
  assert.equal(createUserSchema.parse(user).email, 'asha@example.com');
  assert.equal(createUserSchema.safeParse({ ...user, status: 'ACTIVE' }).success, false);
  assert.equal(createUserSchema.parse({ ...user, employeeCode: '' }).employeeCode, null);
  assert.equal(updateUserSchema.safeParse({}).success, false);
  assert.equal(updateUserSchema.safeParse({ fullName: 'New Name' }).success, true);
});

test('a partial update does not clear omitted fields', () => {
  const out = updateUserSchema.parse({ fullName: 'New Name' });
  assert.equal(out.employeeCode, undefined);
  assert.equal(out.departmentId, undefined);
  assert.deepEqual(updateDepartmentSchema.parse({ name: 'Stores' }), { name: 'Stores' });
});

test('list queries are bounded', () => {
  assert.equal(userListQuery.parse({}).pageSize, 20);
  assert.equal(userListQuery.safeParse({ pageSize: '1000' }).success, false);
  assert.equal(userListQuery.safeParse({ sortBy: 'passwordHash' }).success, false);
});

test('department and auth rules', () => {
  assert.equal(createDepartmentSchema.parse({ code: 'rnd', name: 'R and D' }).code, 'RND');
  assert.equal(createDepartmentSchema.safeParse({ code: 'a b', name: 'X Y' }).success, false);
  assert.equal(loginSchema.safeParse({ email: 'bad', password: 'x' }).success, false);
  assert.equal(changePasswordSchema.safeParse({ currentPassword: 'Str0ng!Passw', newPassword: 'Str0ng!Passw' }).success, false);
});
