/** Test types, standards and methods. */
import { Prisma, TestStandard } from '@prisma/client';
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
async function lockLive(db: Db, table: 'test_standards' | 'customers', id: number, what: string) {
  const rows = await db.$queryRaw<{ id: bigint }[]>(
    Prisma.sql`SELECT id FROM ${Prisma.raw(table)} WHERE id = ${BigInt(id)} AND deleted_at IS NULL FOR SHARE`);
  if (!rows.length) throw badRequest(`The selected ${what} does not exist`);
}

const audit = (db: Db, m: RequestMeta, actor: AuthUser, action: string, entityType: string, entityId: number,
  oldValue?: unknown, newValue?: unknown) => writeAudit(db, m, { userId: actor.id, action, entityType, entityId, oldValue, newValue });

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
    await db.testStandard.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await audit(db, m, actor, 'DELETE', 'test_standard', id, before);
  });
}
