import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { DEPARTMENT_ROLES, RETIRED_ROLES, SUPER_ADMIN } from '../../config/permissions';
import { writeAudit } from '../audit/audit.service';
import * as repo from './users.repository';
import { canManageRole, departmentScope, inScope } from './users.policy';
import { createUserSchema, updateUserSchema, userListQuery } from './users.validation';

export async function listUsers(actor: AuthUser, q: z.output<typeof userListQuery>) {
  const scope = departmentScope(actor);
  const and: Prisma.UserWhereInput[] = [{ deletedAt: null }];
  if (scope !== undefined) and.push({ departmentId: BigInt(scope) });
  if (q.departmentId) and.push({ departmentId: BigInt(q.departmentId) });
  if (q.roleId) and.push({ roleId: BigInt(q.roleId) });
  if (q.status) and.push({ status: q.status });
  if (q.search) {
    const match: Prisma.StringFilter = { contains: q.search, mode: 'insensitive' };
    and.push({ OR: [{ fullName: match }, { email: match }, { employeeCode: { contains: q.search, mode: 'insensitive' } }] });
  }
  const [rows, total] = await repo.list({ AND: and }, { [q.sortBy]: q.sortDir }, (q.page - 1) * q.pageSize, q.pageSize);
  return { data: rows.map(repo.toDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function getUser(actor: AuthUser, id: number) {
  const row = await repo.findLive(prisma, id);
  // Out-of-scope records look the same as missing ones.
  if (!row || !inScope(actor, row.department ? Number(row.department.id) : null)) throw notFound('User');
  return repo.toDto(row);
}

async function assertRole(db: Db, actor: AuthUser, roleId: number) {
  const role = await repo.roleWithPermissions(db, roleId);
  if (!role) throw badRequest('Selected role does not exist');
  if (!canManageRole(actor, role.code, role.permissions.map((p) => p.permission.code))) {
    throw forbidden('You cannot manage users with this role');
  }
  return role;
}

/** For new users and role changes. Existing holders of a retired role can still be edited or deactivated. */
function assertInUse(roleCode: string) {
  if (RETIRED_ROLES.includes(roleCode)) throw badRequest('This role is no longer used');
}

async function assertDepartment(db: Db, departmentId: number | null, roleCode: string) {
  if (departmentId === null) {
    if (DEPARTMENT_ROLES.includes(roleCode)) throw badRequest('A department is required for this role');
    return;
  }
  const d = await db.department.findFirst({ where: { id: BigInt(departmentId), deletedAt: null, status: 'ACTIVE' } });
  if (!d) throw badRequest('Selected department does not exist or is inactive');
}

function assertInScope(actor: AuthUser, departmentId: number | null) {
  if (!inScope(actor, departmentId)) throw forbidden('You can only manage users in your own department');
}

async function assertUnique(db: Db, email?: string, employeeCode?: string | null, excludeId?: number) {
  const not = excludeId ? { id: BigInt(excludeId) } : undefined;
  if (email && (await db.user.findFirst({ where: { email, deletedAt: null, NOT: not } }))) {
    throw conflict('A user with this email already exists');
  }
  if (employeeCode && (await db.user.findFirst({
    where: { employeeCode: { equals: employeeCode, mode: 'insensitive' }, deletedAt: null, NOT: not },
  }))) {
    throw conflict('This employee code is already in use');
  }
}

/** Serialises changes that could remove the last active Super Admin. */
async function lockAdminChanges(db: Db) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
}

async function assertNotLastSuperAdmin(db: Db, id: number) {
  const others = await db.user.count({
    where: { id: { not: BigInt(id) }, status: 'ACTIVE', deletedAt: null, role: { code: SUPER_ADMIN } },
  });
  if (others === 0) throw conflict('At least one active Super Admin is required');
}

async function loadTarget(db: Db, actor: AuthUser, id: number) {
  const row = await repo.findLive(db, id);
  if (!row || !inScope(actor, row.department ? Number(row.department.id) : null)) throw notFound('User');
  await assertRole(db, actor, Number(row.role.id));
  return row;
}

const revokeSessions = (db: Db, id: number) =>
  db.refreshToken.updateMany({ where: { userId: BigInt(id), revokedAt: null }, data: { revokedAt: new Date() } });

const invalidateResets = (db: Db, id: number) =>
  db.passwordResetToken.updateMany({ where: { userId: BigInt(id), usedAt: null }, data: { usedAt: new Date() } });

export async function createUser(actor: AuthUser, input: z.output<typeof createUserSchema>, meta: RequestMeta) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  return prisma.$transaction(async (db) => {
    const role = await assertRole(db, actor, input.roleId);
    assertInUse(role.code);
    assertInScope(actor, input.departmentId ?? null);
    await assertDepartment(db, input.departmentId ?? null, role.code);
    await assertUnique(db, input.email, input.employeeCode);
    const row = await db.user.create({
      data: {
        fullName: input.fullName, email: input.email, employeeCode: input.employeeCode ?? null,
        roleId: role.id, departmentId: input.departmentId ? BigInt(input.departmentId) : null,
        passwordHash, mustChangePassword: true,
      },
      select: repo.publicSelect,
    });
    const dto = repo.toDto(row);
    await writeAudit(db, meta, { userId: actor.id, action: 'CREATE', entityType: 'user', entityId: dto.id, newValue: dto });
    return dto;
  });
}

export async function updateUser(actor: AuthUser, id: number, input: z.output<typeof updateUserSchema>, meta: RequestMeta) {
  return prisma.$transaction(async (db) => {
    await lockAdminChanges(db);
    const before = await loadTarget(db, actor, id);
    const roleId = input.roleId ?? Number(before.role.id);
    const roleChanged = roleId !== Number(before.role.id);
    const departmentId = input.departmentId !== undefined
      ? input.departmentId
      : before.department ? Number(before.department.id) : null;
    const departmentChanged = departmentId !== (before.department ? Number(before.department.id) : null);

    assertInScope(actor, departmentId);
    const role = roleChanged ? await assertRole(db, actor, roleId) : before.role;
    if (roleChanged) assertInUse(role.code);
    if (roleChanged) {
      if (id === actor.id) throw conflict('You cannot change your own role');
      if (before.role.code === SUPER_ADMIN) await assertNotLastSuperAdmin(db, id);
    }
    if (roleChanged || departmentChanged) await assertDepartment(db, departmentId, role.code);
    await assertUnique(db, input.email, input.employeeCode, id);

    const row = await db.user.update({
      where: { id: BigInt(id) },
      data: {
        fullName: input.fullName, email: input.email, employeeCode: input.employeeCode,
        roleId: BigInt(roleId), departmentId: departmentId === null ? null : BigInt(departmentId),
      },
      select: repo.publicSelect,
    });
    // A reset link sent to the old address must stop working.
    if (input.email && input.email !== before.email) await invalidateResets(db, id);
    const dto = repo.toDto(row);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'UPDATE', entityType: 'user', entityId: id, oldValue: repo.toDto(before), newValue: dto,
    });
    return dto;
  });
}

export async function setStatus(actor: AuthUser, id: number, status: 'ACTIVE' | 'INACTIVE', meta: RequestMeta) {
  if (id === actor.id && status === 'INACTIVE') throw conflict('You cannot deactivate your own account');
  return prisma.$transaction(async (db) => {
    await lockAdminChanges(db);
    const before = await loadTarget(db, actor, id);
    if (status === 'INACTIVE' && before.role.code === SUPER_ADMIN) await assertNotLastSuperAdmin(db, id);
    const row = await db.user.update({
      where: { id: BigInt(id) },
      data: { status, failedLoginAttempts: 0, lockedUntil: null },
      select: repo.publicSelect,
    });
    if (status === 'INACTIVE') { await revokeSessions(db, id); await invalidateResets(db, id); }
    await writeAudit(db, meta, {
      userId: actor.id, action: status === 'ACTIVE' ? 'ACTIVATE' : 'DEACTIVATE', entityType: 'user', entityId: id,
      oldValue: { status: before.status }, newValue: { status },
    });
    return repo.toDto(row);
  });
}

export async function adminResetPassword(actor: AuthUser, id: number, password: string, meta: RequestMeta) {
  if (id === actor.id) throw conflict('Use Change Password for your own account');
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction(async (db) => {
    await loadTarget(db, actor, id);
    await db.user.update({
      where: { id: BigInt(id) },
      data: { passwordHash, mustChangePassword: true, failedLoginAttempts: 0, lockedUntil: null },
    });
    await revokeSessions(db, id);
    await invalidateResets(db, id);
    await writeAudit(db, meta, { userId: actor.id, action: 'PASSWORD_RESET_BY_ADMIN', entityType: 'user', entityId: id });
  });
}

export async function deleteUser(actor: AuthUser, id: number, meta: RequestMeta) {
  if (id === actor.id) throw conflict('You cannot delete your own account');
  await prisma.$transaction(async (db) => {
    await lockAdminChanges(db);
    const before = await loadTarget(db, actor, id);
    if (before.role.code === SUPER_ADMIN) await assertNotLastSuperAdmin(db, id);
    await db.user.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await revokeSessions(db, id);
    await invalidateResets(db, id);
    await writeAudit(db, meta, { userId: actor.id, action: 'DELETE', entityType: 'user', entityId: id, oldValue: repo.toDto(before) });
  });
}
