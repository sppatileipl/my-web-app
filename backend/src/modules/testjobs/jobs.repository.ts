import { Prisma, TestParameter } from '@prisma/client';
import { Db } from '../../lib/prisma';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { Entry, evaluate, EvaluationInput, ParameterDef, ParameterKind, ParameterScope, Verdict } from '../testmaster/evaluation';
import * as policy from './jobs.policy';

const person = { select: { fullName: true } } as const;

export const listInclude = {
  sample: { select: { sampleCode: true, description: true, request: { select: { requestNumber: true, priority: true } } } },
  template: { select: { code: true, revision: true, name: true, layout: true, rowHeading: true,
    procedureText: true, acceptanceCriteria: true } },
  engineer: person,
  equipment: { where: { deletedAt: null }, orderBy: { id: 'asc' }, include: { equipment: true } },
} satisfies Prisma.TestJobInclude;

export const detailInclude = {
  ...listInclude,
  submitter: person,
  creator: person,
  parameters: { orderBy: { sortOrder: 'asc' } },
  results: { where: { deletedAt: null } },
  logs: { where: { deletedAt: null }, orderBy: [{ loggedOn: 'asc' }, { id: 'asc' }], include: { creator: person } },
  timeEntries: { orderBy: { id: 'asc' }, include: { starter: person, stopper: person } },
  attachments: { where: { deletedAt: null }, orderBy: { id: 'asc' }, include: { uploader: person } },
  events: { orderBy: { id: 'desc' }, include: { performer: person } },
} satisfies Prisma.TestJobInclude;

export type JobRow = Prisma.TestJobGetPayload<{ include: typeof listInclude }>;
export type FullJob = Prisma.TestJobGetPayload<{ include: typeof detailInclude }>;

export async function loadJob(db: Db, id: number): Promise<FullJob> {
  const row = await db.testJob.findFirst({ where: { id: BigInt(id), deletedAt: null }, include: detailInclude });
  if (!row) throw notFound('Test job');
  return row;
}

/** Locks the job row until the transaction ends, then reads it. */
export async function lockJob(db: Db, id: number, version?: number) {
  await db.$queryRaw`SELECT id FROM test_jobs WHERE id = ${BigInt(id)} FOR UPDATE`;
  const job = await loadJob(db, id);
  if (version !== undefined && job.version !== version) {
    throw conflict('Someone else changed this job. Reload the page and try again.');
  }
  return job;
}

export const timerRunning = (job: Pick<FullJob, 'timeEntries'>) => job.timeEntries.some((e) => !e.stoppedAt);

export const actionsFor = (job: FullJob, actor: AuthUser) =>
  policy.jobActions({ status: job.status, engineerId: Number(job.engineerId), timerRunning: timerRunning(job) }, actor);

export function requireAction(job: FullJob, actor: AuthUser, action: keyof ReturnType<typeof policy.jobActions>) {
  if (actionsFor(job, actor)[action]) return;
  if (!actor.permissions.includes('jobs.assign') && Number(job.engineerId) !== actor.id) {
    throw forbidden('This job is assigned to another engineer');
  }
  throw conflict('This action is not possible in the present state of the job. Reload the page.');
}

const decimal = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

export const parameterDto = (p: TestParameter) => ({
  key: p.paramKey, name: p.name, clauseNo: p.clauseNo, specification: p.specification,
  condition: p.conditionText, kind: p.kind as ParameterKind, scope: p.scope as ParameterScope, unit: p.unit, decimals: p.decimals,
  min: decimal(p.minValue), max: decimal(p.maxValue), nominal: decimal(p.nominalValue),
  formula: p.formula, required: p.required,
});

/** Rebuilds what the engineer entered from the stored cells. */
export function storedInput(job: FullJob): EvaluationInput {
  const keys = new Map(job.parameters.map((p) => [String(p.id), p.paramKey]));
  const values = (label: string | null) => Object.fromEntries(
    job.results.filter((r) => r.rowLabel === label).map((r) => [
      keys.get(String(r.parameterId))!,
      { value: r.valueText, verdict: r.enteredVerdict as Verdict | null } as Entry,
    ]));
  return {
    common: values(null),
    rows: (job.rowLabels as string[]).map((label) => ({ label, values: values(label) })),
  };
}

export function evaluateJob(job: FullJob) {
  const definitions: ParameterDef[] = job.parameters.map(parameterDto);
  const evaluation = evaluate(definitions, storedInput(job));
  const notOk = job.logs.filter((l) => l.condition === 'NOT_OK').length;
  return { evaluation, verdict: policy.jobVerdict(evaluation.verdict, notOk, job.calibrationLapsed) };
}

export const addEvent = (db: Db, jobId: bigint, actor: AuthUser, eventType: string, details: string | null = null) =>
  db.testJobEvent.create({
    data: { jobId, eventType, details: details?.slice(0, 1000) ?? null, performedBy: BigInt(actor.id) },
  });

export const auditJob = (db: Db, meta: RequestMeta, actor: AuthUser, action: string, id: number | bigint,
  oldValue?: unknown, newValue?: unknown) =>
  writeAudit(db, meta, { userId: actor.id, action, entityType: 'test_job', entityId: Number(id), oldValue, newValue });

/** Every change raises the version, so a stale screen cannot overwrite newer work. */
export const touch = (db: Db, id: bigint, data: Prisma.TestJobUncheckedUpdateInput = {}) =>
  db.testJob.update({ where: { id }, data: { ...data, version: { increment: 1 } } });

/** Recalculates and stores the verdict after anything that can change it. */
export async function refreshVerdict(db: Db, id: number) {
  const job = await loadJob(db, id);
  const { verdict } = evaluateJob(job);
  if (verdict !== job.verdict) await db.testJob.update({ where: { id: job.id }, data: { verdict } });
}
