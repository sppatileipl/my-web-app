/** Test types, standards and methods. */
import { Prisma, TestMethod, TestStandard, TestType } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import * as v from './testmaster.validation';

interface ListQuery { page: number; pageSize: number; search?: string; status?: string; sortBy: 'code' | 'name'; sortDir: 'asc' | 'desc' }

export const duplicateAware = async <T>(message: string, work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (e) {
    // Two people saving the same code at once: the unique index decides.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict(message);
    throw e;
  }
};

const like = (value: string) => ({ contains: value, mode: 'insensitive' as const });
const page = (q: ListQuery) => ({ skip: (q.page - 1) * q.pageSize, take: q.pageSize });
const meta = (q: ListQuery, total: number) => ({ page: q.page, pageSize: q.pageSize, total });
const otherWithCode = (value: string, excludeId?: number) => ({
  deletedAt: null, code: { equals: value, mode: 'insensitive' as const }, NOT: excludeId ? { id: BigInt(excludeId) } : undefined,
});

/** Locks a parent row so it cannot be deleted while a child is being linked to it. */
async function lockLive(db: Db, table: 'test_types' | 'test_standards' | 'customers', id: number, what: string) {
  const rows = await db.$queryRaw<{ id: bigint }[]>(
    Prisma.sql`SELECT id FROM ${Prisma.raw(table)} WHERE id = ${BigInt(id)} AND deleted_at IS NULL FOR SHARE`);
  if (!rows.length) throw badRequest(`The selected ${what} does not exist`);
}

const audit = (db: Db, m: RequestMeta, actor: AuthUser, action: string, entityType: string, entityId: number,
  oldValue?: unknown, newValue?: unknown) => writeAudit(db, m, { userId: actor.id, action, entityType, entityId, oldValue, newValue });

// ---------- test types ----------
const typeDto = (t: TestType) => ({
  id: Number(t.id), code: t.code, name: t.name, discipline: t.discipline, description: t.description, status: t.status,
});

async function liveType(db: Db, id: number) {
  const row = await db.testType.findFirst({ where: { id: BigInt(id), deletedAt: null } });
  if (!row) throw notFound('Test type');
  return row;
}

export async function listTypes(q: ListQuery) {
  const where = {
    deletedAt: null, status: q.status,
    OR: q.search ? [{ code: like(q.search) }, { name: like(q.search) }, { discipline: like(q.search) }] : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.testType.findMany({ where, orderBy: { [q.sortBy]: q.sortDir }, ...page(q) }),
    prisma.testType.count({ where }),
  ]);
  return { data: rows.map(typeDto), meta: meta(q, total) };
}

export function saveType(actor: AuthUser, id: number | null, input: z.output<typeof v.typeSchema>, m: RequestMeta) {
  const message = 'A test type with this code already exists';
  return duplicateAware(message, () => prisma.$transaction(async (db) => {
    const before = id ? typeDto(await liveType(db, id)) : undefined;
    if (await db.testType.findFirst({ where: otherWithCode(input.code, id ?? undefined) })) throw conflict(message);
    const row = id
      ? await db.testType.update({ where: { id: BigInt(id) }, data: input })
      : await db.testType.create({ data: input });
    const out = typeDto(row);
    await audit(db, m, actor, id ? 'UPDATE' : 'CREATE', 'test_type', out.id, before, out);
    return out;
  }));
}

export function deleteType(actor: AuthUser, id: number, m: RequestMeta) {
  return prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT id FROM test_types WHERE id = ${BigInt(id)} FOR UPDATE`;
    const before = typeDto(await liveType(db, id));
    if (await db.testMethod.count({ where: { testTypeId: BigInt(id), deletedAt: null } })) {
      throw conflict('Test methods use this type. Make it inactive instead.');
    }
    await db.testType.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await audit(db, m, actor, 'DELETE', 'test_type', id, before);
  });
}

// ---------- standards ----------
const standardInclude = { customer: { select: { name: true } } } as const;
const standardDto = (s: TestStandard & { customer: { name: string } | null }) => ({
  id: Number(s.id), code: s.code, name: s.title, title: s.title, body: s.body, edition: s.edition,
  customerId: s.customerId === null ? null : Number(s.customerId), customerName: s.customer?.name ?? null, status: s.status,
});

async function liveStandard(db: Db, id: number) {
  const row = await db.testStandard.findFirst({ where: { id: BigInt(id), deletedAt: null }, include: standardInclude });
  if (!row) throw notFound('Standard');
  return row;
}

export async function listStandards(q: ListQuery) {
  const where = {
    deletedAt: null, status: q.status,
    OR: q.search ? [{ code: like(q.search) }, { title: like(q.search) }] : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.testStandard.findMany({
      where, include: standardInclude, orderBy: { [q.sortBy === 'name' ? 'title' : 'code']: q.sortDir }, ...page(q),
    }),
    prisma.testStandard.count({ where }),
  ]);
  return { data: rows.map(standardDto), meta: meta(q, total) };
}

export function saveStandard(actor: AuthUser, id: number | null, input: z.output<typeof v.standardSchema>, m: RequestMeta) {
  const message = 'This standard number already exists';
  return duplicateAware(message, () => prisma.$transaction(async (db) => {
    const before = id ? standardDto(await liveStandard(db, id)) : undefined;
    if (await db.testStandard.findFirst({ where: otherWithCode(input.code, id ?? undefined) })) throw conflict(message);
    if (input.customerId) await lockLive(db, 'customers', input.customerId, 'customer');
    const data = { ...input, customerId: input.customerId ? BigInt(input.customerId) : null };
    const row = id
      ? await db.testStandard.update({ where: { id: BigInt(id) }, data, include: standardInclude })
      : await db.testStandard.create({ data, include: standardInclude });
    const out = standardDto(row);
    await audit(db, m, actor, id ? 'UPDATE' : 'CREATE', 'test_standard', out.id, before, out);
    return out;
  }));
}

export function deleteStandard(actor: AuthUser, id: number, m: RequestMeta) {
  return prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT id FROM test_standards WHERE id = ${BigInt(id)} FOR UPDATE`;
    const before = standardDto(await liveStandard(db, id));
    if (await db.testMethod.count({ where: { standardId: BigInt(id), deletedAt: null } })) {
      throw conflict('Test methods use this standard. Make it inactive instead.');
    }
    await db.testStandard.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await audit(db, m, actor, 'DELETE', 'test_standard', id, before);
  });
}

// ---------- methods ----------
const methodInclude = { testType: { select: { name: true } }, standard: { select: { code: true } } } as const;
const methodDto = (x: TestMethod & { testType: { name: string }; standard: { code: string } | null }) => ({
  id: Number(x.id), code: x.code, name: x.name, testTypeId: Number(x.testTypeId), testTypeName: x.testType.name,
  standardId: x.standardId === null ? null : Number(x.standardId), standardCode: x.standard?.code ?? null,
  clauseNo: x.clauseNo, sopReference: x.sopReference, description: x.description,
  estimatedHours: x.estimatedHours === null ? null : Number(x.estimatedHours), status: x.status,
});

async function liveMethod(db: Db, id: number) {
  const row = await db.testMethod.findFirst({ where: { id: BigInt(id), deletedAt: null }, include: methodInclude });
  if (!row) throw notFound('Test method');
  return row;
}

export async function listMethods(q: ListQuery) {
  const where = {
    deletedAt: null, status: q.status,
    OR: q.search ? [{ code: like(q.search) }, { name: like(q.search) }] : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.testMethod.findMany({ where, include: methodInclude, orderBy: { [q.sortBy]: q.sortDir }, ...page(q) }),
    prisma.testMethod.count({ where }),
  ]);
  return { data: rows.map(methodDto), meta: meta(q, total) };
}

export function saveMethod(actor: AuthUser, id: number | null, input: z.output<typeof v.methodSchema>, m: RequestMeta) {
  const message = 'A test method with this code already exists';
  return duplicateAware(message, () => prisma.$transaction(async (db) => {
    const before = id ? methodDto(await liveMethod(db, id)) : undefined;
    if (await db.testMethod.findFirst({ where: otherWithCode(input.code, id ?? undefined) })) throw conflict(message);
    await lockLive(db, 'test_types', input.testTypeId, 'test type');
    if (input.standardId) await lockLive(db, 'test_standards', input.standardId, 'standard');
    const data = {
      ...input, testTypeId: BigInt(input.testTypeId), standardId: input.standardId ? BigInt(input.standardId) : null,
    };
    const row = id
      ? await db.testMethod.update({ where: { id: BigInt(id) }, data, include: methodInclude })
      : await db.testMethod.create({ data, include: methodInclude });
    const out = methodDto(row);
    await audit(db, m, actor, id ? 'UPDATE' : 'CREATE', 'test_method', out.id, before, out);
    return out;
  }));
}

export function deleteMethod(actor: AuthUser, id: number, m: RequestMeta) {
  return prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT id FROM test_methods WHERE id = ${BigInt(id)} FOR UPDATE`;
    const before = methodDto(await liveMethod(db, id));
    if (await db.testTemplate.count({ where: { methodId: BigInt(id), deletedAt: null } })) {
      throw conflict('Test templates use this method. Make it inactive instead.');
    }
    await db.testMethod.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await audit(db, m, actor, 'DELETE', 'test_method', id, before);
  });
}
