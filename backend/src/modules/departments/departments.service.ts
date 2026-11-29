import { Department, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { createDepartmentSchema, departmentListQuery, updateDepartmentSchema } from './departments.validation';

const toDto = (d: Department) => ({
  id: Number(d.id), code: d.code, name: d.name, requiresHeadApproval: d.requiresHeadApproval, status: d.status,
});

export async function listDepartments(q: z.output<typeof departmentListQuery>) {
  const where: Prisma.DepartmentWhereInput = {
    deletedAt: null,
    status: q.status,
    OR: q.search
      ? [{ code: { contains: q.search, mode: 'insensitive' } }, { name: { contains: q.search, mode: 'insensitive' } }]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.department.findMany({ where, orderBy: { [q.sortBy]: q.sortDir }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    prisma.department.count({ where }),
  ]);
  return { data: rows.map(toDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

async function assertUnique(db: Db, code?: string, name?: string, excludeId?: number) {
  const or: Prisma.DepartmentWhereInput[] = [];
  if (code) or.push({ code: { equals: code, mode: 'insensitive' } });
  if (name) or.push({ name: { equals: name, mode: 'insensitive' } });
  if (!or.length) return;
  const hit = await db.department.findFirst({
    where: { deletedAt: null, OR: or, NOT: excludeId ? { id: BigInt(excludeId) } : undefined },
  });
  if (hit) throw conflict('A department with this code or name already exists');
}

async function findLive(db: Db, id: number) {
  const d = await db.department.findFirst({ where: { id: BigInt(id), deletedAt: null } });
  if (!d) throw notFound('Department');
  return d;
}

export const createDepartment = (actor: AuthUser, input: z.output<typeof createDepartmentSchema>, meta: RequestMeta) =>
  prisma.$transaction(async (db) => {
    await assertUnique(db, input.code, input.name);
    const dto = toDto(await db.department.create({ data: input }));
    await writeAudit(db, meta, { userId: actor.id, action: 'CREATE', entityType: 'department', entityId: dto.id, newValue: dto });
    return dto;
  });

export const updateDepartment = (actor: AuthUser, id: number, input: z.output<typeof updateDepartmentSchema>, meta: RequestMeta) =>
  prisma.$transaction(async (db) => {
    const before = toDto(await findLive(db, id));
    await assertUnique(db, input.code, input.name, id);
    const dto = toDto(await db.department.update({ where: { id: BigInt(id) }, data: input }));
    await writeAudit(db, meta, {
      userId: actor.id, action: 'UPDATE', entityType: 'department', entityId: id, oldValue: before, newValue: dto,
    });
    return dto;
  });

export const deleteDepartment = (actor: AuthUser, id: number, meta: RequestMeta) =>
  prisma.$transaction(async (db) => {
    const before = toDto(await findLive(db, id));
    if (await db.user.count({ where: { departmentId: BigInt(id), deletedAt: null } })) {
      throw conflict('Move or delete the users in this department first');
    }
    if (await db.testRequest.count({
      where: { departmentId: BigInt(id), deletedAt: null, status: { notIn: ['REJECTED', 'CANCELLED'] } },
    })) {
      throw conflict('This department has test requests. Make it inactive instead.');
    }
    await db.department.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await writeAudit(db, meta, { userId: actor.id, action: 'DELETE', entityType: 'department', entityId: id, oldValue: before });
  });
