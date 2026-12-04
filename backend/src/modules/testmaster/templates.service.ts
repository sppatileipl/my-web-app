/**
 * Template life cycle: DRAFT (editable) -> ACTIVE (frozen, usable) -> RETIRED.
 * A change to an active template is made in a new revision.
 */
import { Prisma, TestTemplate, TestTemplateParameter } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { checkParameters, evaluate, EvaluationInput, ParameterDef, ParameterKind, ParameterScope } from './evaluation';
import { duplicateAware } from './masters.service';
import * as v from './testmaster.validation';

const decimal = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

export const toParameterDto = (p: TestTemplateParameter) => ({
  key: p.paramKey, name: p.name, clauseNo: p.clauseNo, specification: p.specification,
  condition: p.conditionText, kind: p.kind as ParameterKind, scope: p.scope as ParameterScope, unit: p.unit, decimals: p.decimals,
  min: decimal(p.minValue), max: decimal(p.maxValue), nominal: decimal(p.nominalValue),
  formula: p.formula, required: p.required,
});

const include = {
  creator: { select: { fullName: true } },
  activator: { select: { fullName: true } },
  parameters: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.TestTemplateInclude;
type FullTemplate = Prisma.TestTemplateGetPayload<{ include: typeof include }>;

const header = (t: TestTemplate) => ({
  id: Number(t.id), code: t.code, revision: t.revision, name: t.name, layout: t.layout, status: t.status,
  referenceStandard: t.referenceStandard, updatedAt: t.updatedAt,
});

const detail = (t: FullTemplate) => ({
  ...header(t),
  planDate: t.planDate?.toISOString().slice(0, 10) ?? null,
  noOfSamples: t.noOfSamples, preparedDesignation: t.preparedDesignation, approvedDesignation: t.approvedDesignation,
  procedureText: t.procedureText, acceptanceCriteria: t.acceptanceCriteria, rowHeading: t.rowHeading,
  defaultRows: t.defaultRows ? t.defaultRows.split('\n') : [],
  version: t.version, createdBy: t.creator.fullName, activatedBy: t.activator?.fullName ?? null, activatedAt: t.activatedAt,
  parameters: t.parameters.map(toParameterDto),
});

async function load(db: Db, id: number) {
  const row = await db.testTemplate.findFirst({ where: { id: BigInt(id), deletedAt: null }, include });
  if (!row) throw notFound('Test plan');
  return row;
}

/** Serialises every change to all revisions that share a code. */
async function lockCode(db: Db, code: string) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`test_template:${code}`}))`;
}

async function lockTemplate(db: Db, id: number, version?: number) {
  const first = await load(db, id);
  await lockCode(db, first.code);
  // Read again: another change may have finished while this one waited for the lock.
  const row = await load(db, id);
  if (version !== undefined && row.version !== version) {
    throw conflict('Someone else changed this test plan. Reload the page and try again.');
  }
  return row;
}

const audit = (db: Db, m: RequestMeta, actor: AuthUser, action: string, id: number, oldValue?: unknown, newValue?: unknown) =>
  writeAudit(db, m, { userId: actor.id, action, entityType: 'test_template', entityId: id, oldValue, newValue });

const parameterRows = (templateId: bigint, parameters: z.output<typeof v.parameterSchema>[]) =>
  parameters.map((p, sortOrder) => ({
    templateId, sortOrder, paramKey: p.key, name: p.name, clauseNo: p.clauseNo, specification: p.specification,
    conditionText: p.condition, kind: p.kind, scope: p.scope, unit: p.unit, decimals: p.decimals,
    minValue: p.min, maxValue: p.max, nominalValue: p.nominal, formula: p.formula, required: p.required,
  }));

type TemplateInput = Omit<z.output<typeof v.createTemplateSchema>, 'code'>;
const columns = (i: TemplateInput) => ({
  name: i.name, layout: i.layout, procedureText: i.procedureText,
  acceptanceCriteria: i.acceptanceCriteria, rowHeading: i.rowHeading, defaultRows: i.defaultRows.join('\n') || null,
  referenceStandard: i.referenceStandard, planDate: i.planDate ? new Date(`${i.planDate}T00:00:00Z`) : null,
  noOfSamples: i.noOfSamples, preparedDesignation: i.preparedDesignation, approvedDesignation: i.approvedDesignation,
});

export async function list(q: z.output<typeof v.templateListQuery>) {
  const like = { contains: q.search ?? '', mode: 'insensitive' as const };
  const where: Prisma.TestTemplateWhereInput = {
    deletedAt: null, status: q.status,
    OR: q.search ? [{ code: like }, { name: like }] : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.testTemplate.findMany({
      where, include, orderBy: [{ [q.sortBy]: q.sortDir }, { revision: 'desc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.testTemplate.count({ where }),
  ]);
  return {
    data: rows.map((t) => ({ ...header(t), parameterCount: t.parameters.length })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

export async function get(id: number) {
  const row = await load(prisma, id);
  const revisions = await prisma.testTemplate.findMany({
    where: { code: row.code, deletedAt: null }, select: { id: true, revision: true, status: true },
    orderBy: { revision: 'desc' },
  });
  return { ...detail(row), revisions: revisions.map((r) => ({ id: Number(r.id), revision: r.revision, status: r.status })) };
}

/** Creates revision 1 of a new code. Revision numbers of deleted drafts stay used. */
async function insertNew(db: Db, actor: AuthUser, code: string, input: TemplateInput) {
  await lockCode(db, code);
  if (await db.testTemplate.findFirst({ where: { code, deletedAt: null } })) {
    throw conflict('This test plan code is already used. Open it and make a new revision, or choose another code.');
  }
  const last = await db.testTemplate.aggregate({ where: { code }, _max: { revision: true } });
  const row = await db.testTemplate.create({
    data: { ...columns(input), code, revision: (last._max.revision ?? 0) + 1, createdBy: BigInt(actor.id) },
  });
  await db.testTemplateParameter.createMany({ data: parameterRows(row.id, input.parameters) });
  return Number(row.id);
}

const duplicateMessage = 'This test plan was changed at the same time. Reload and try again.';

export function create(actor: AuthUser, input: z.output<typeof v.createTemplateSchema>, m: RequestMeta) {
  return duplicateAware(duplicateMessage, () => prisma.$transaction(async (db) => {
    const id = await insertNew(db, actor, input.code, input);
    await audit(db, m, actor, 'CREATE', id, undefined, detail(await load(db, id)));
    return { id };
  }));
}

export function update(actor: AuthUser, id: number, input: z.output<typeof v.updateTemplateSchema>, m: RequestMeta) {
  return prisma.$transaction(async (db) => {
    const row = await lockTemplate(db, id, input.version);
    if (row.status !== 'DRAFT') throw conflict('Only a draft can be edited. Make a new revision.');
    const before = detail(row);
    await db.testTemplate.update({ where: { id: row.id }, data: { ...columns(input), version: { increment: 1 } } });
    // Draft parameters are replaced as a whole; the audit record keeps the old ones.
    await db.testTemplateParameter.deleteMany({ where: { templateId: row.id } });
    await db.testTemplateParameter.createMany({ data: parameterRows(row.id, input.parameters) });
    await audit(db, m, actor, 'UPDATE', id, before, detail(await load(db, id)));
    return { id };
  });
}

export function activate(actor: AuthUser, id: number, version: number, m: RequestMeta) {
  return duplicateAware(duplicateMessage, () => prisma.$transaction(async (db) => {
    const row = await lockTemplate(db, id, version);
    if (row.status !== 'DRAFT') throw conflict('Only a draft can be activated');
    if (!row.parameters.length) throw badRequest('Add at least one test requirement before activating');
    const problems = checkParameters(row.parameters.map(toParameterDto));
    if (problems.length) throw badRequest(`Correct the parameters first: ${problems[0].message}`);
    const previous = await db.testTemplate.findFirst({ where: { code: row.code, status: 'ACTIVE', deletedAt: null } });
    if (previous) {
      await db.testTemplate.update({ where: { id: previous.id }, data: { status: 'RETIRED', version: { increment: 1 } } });
      await audit(db, m, actor, 'RETIRE', Number(previous.id), { status: 'ACTIVE' },
        { status: 'RETIRED', replacedByRevision: row.revision });
    }
    await db.testTemplate.update({
      where: { id: row.id },
      data: { status: 'ACTIVE', activatedAt: new Date(), activatedBy: BigInt(actor.id), version: { increment: 1 } },
    });
    await audit(db, m, actor, 'ACTIVATE', id, { status: 'DRAFT' }, detail(await load(db, id)));
    return { id };
  }));
}

export function retire(actor: AuthUser, id: number, version: number, m: RequestMeta) {
  return prisma.$transaction(async (db) => {
    const row = await lockTemplate(db, id, version);
    if (row.status !== 'ACTIVE') throw conflict('Only an active test plan can be retired');
    await db.testTemplate.update({ where: { id: row.id }, data: { status: 'RETIRED', version: { increment: 1 } } });
    await audit(db, m, actor, 'RETIRE', id, { status: 'ACTIVE' }, { status: 'RETIRED' });
    return { id };
  });
}

const asInput = (t: FullTemplate): TemplateInput => {
  const d = detail(t);
  return {
    name: d.name, layout: t.layout as TemplateInput['layout'], procedureText: d.procedureText,
    acceptanceCriteria: d.acceptanceCriteria, rowHeading: d.rowHeading, defaultRows: d.defaultRows,
    parameters: d.parameters, referenceStandard: d.referenceStandard, planDate: d.planDate,
    noOfSamples: d.noOfSamples, preparedDesignation: d.preparedDesignation, approvedDesignation: d.approvedDesignation,
  };
};

export function newRevision(actor: AuthUser, id: number, m: RequestMeta) {
  return duplicateAware(duplicateMessage, () => prisma.$transaction(async (db) => {
    const source = await lockTemplate(db, id);
    if (await db.testTemplate.findFirst({ where: { code: source.code, status: 'DRAFT', deletedAt: null } })) {
      throw conflict('A draft revision of this test plan already exists');
    }
    const last = await db.testTemplate.aggregate({ where: { code: source.code }, _max: { revision: true } });
    // A new revision gets its own date.
    const input = { ...asInput(source), planDate: null };
    const row = await db.testTemplate.create({
      data: { ...columns(input), code: source.code, revision: last._max.revision! + 1, createdBy: BigInt(actor.id) },
    });
    await db.testTemplateParameter.createMany({ data: parameterRows(row.id, input.parameters) });
    await audit(db, m, actor, 'CREATE', Number(row.id), undefined,
      { code: source.code, revision: row.revision, copiedFromRevision: source.revision });
    return { id: Number(row.id) };
  }));
}

/** For example the same cable test with the limit of another conductor size. */
export function copy(actor: AuthUser, id: number, input: z.output<typeof v.copySchema>, m: RequestMeta) {
  return duplicateAware(duplicateMessage, () => prisma.$transaction(async (db) => {
    const source = await load(db, id);
    const newId = await insertNew(db, actor, input.code, { ...asInput(source), name: input.name });
    await audit(db, m, actor, 'CREATE', newId, undefined,
      { code: input.code, name: input.name, copiedFrom: `${source.code} rev ${source.revision}` });
    return { id: newId };
  }));
}

export function remove(actor: AuthUser, id: number, version: number, m: RequestMeta) {
  return prisma.$transaction(async (db) => {
    const row = await lockTemplate(db, id, version);
    if (row.status !== 'DRAFT') throw conflict('Only a draft can be deleted. Retire an active test plan instead.');
    await db.testTemplate.update({ where: { id: row.id }, data: { deletedAt: new Date(), version: { increment: 1 } } });
    await audit(db, m, actor, 'DELETE', id, detail(row));
  });
}

/** Tries the limits and formulas with sample readings. Nothing is saved. */
export async function tryOut(id: number, input: EvaluationInput) {
  const row = await load(prisma, id);
  const definitions: ParameterDef[] = row.parameters.map(toParameterDto);
  return evaluate(definitions, input);
}
