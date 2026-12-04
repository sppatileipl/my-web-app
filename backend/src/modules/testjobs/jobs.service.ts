/** Creating, scheduling and managing test jobs. */
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { assertEquipmentUsable } from '../equipment/equipment.service';
import { toDbDate } from '../equipment/equipment.repository';
import { lockRequest } from '../requests/requests.service';
import { todayInIndia } from '../requests/requests.policy';
import { jobEngineerEvent } from '../notifications/events';
import * as policy from './jobs.policy';
import * as v from './jobs.validation';
import { toJobDetailDto, toJobRowDto } from './jobs.dto';
import { addEvent, auditJob, listInclude, loadJob, lockJob, requireAction, touch } from './jobs.repository';

const like = (value: string) => ({ contains: value, mode: 'insensitive' as const });

export async function listJobs(actor: AuthUser, q: z.output<typeof v.jobListQuery>) {
  const and: Prisma.TestJobWhereInput[] = [{ deletedAt: null }];
  if (q.status) and.push({ status: q.status });
  if (q.verdict) and.push({ verdict: q.verdict });
  if (q.engineerId) and.push({ engineerId: BigInt(q.engineerId) });
  if (q.sampleId) and.push({ sampleId: BigInt(q.sampleId) });
  if (q.equipmentId) and.push({ equipment: { some: { equipmentId: BigInt(q.equipmentId), deletedAt: null } } });
  if (q.mine === 'true') and.push({ engineerId: BigInt(actor.id) });
  if (q.overdue === 'true') {
    and.push({ status: { in: policy.OPEN_JOB_STATUSES }, plannedEnd: { lt: toDbDate(todayInIndia())! } });
  }
  if (q.search) {
    and.push({ OR: [
      { jobNumber: like(q.search) }, { sample: { is: { sampleCode: like(q.search) } } },
      { template: { is: { name: like(q.search) } } }, { engineer: { is: { fullName: like(q.search) } } },
    ] });
  }
  const where = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.testJob.findMany({
      where, include: listInclude, orderBy: [{ [q.sortBy]: q.sortDir }, { id: 'desc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.testJob.count({ where }),
  ]);
  return { data: rows.map(toJobRowDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

const overlapping = (from: string, to: string): Prisma.TestJobWhereInput => ({
  deletedAt: null, plannedStart: { lte: toDbDate(to)! }, plannedEnd: { gte: toDbDate(from)! },
});

export async function calendar(q: z.output<typeof v.calendarQuery>) {
  const limit = 500;
  const rows = await prisma.testJob.findMany({
    where: {
      ...overlapping(q.from, q.to), status: { not: 'CANCELLED' },
      engineerId: q.engineerId ? BigInt(q.engineerId) : undefined,
      equipment: q.equipmentId ? { some: { equipmentId: BigInt(q.equipmentId), deletedAt: null } } : undefined,
    },
    include: listInclude, orderBy: [{ plannedStart: 'asc' }, { id: 'asc' }], take: limit + 1,
  });
  return { data: rows.slice(0, limit).map(toJobRowDto), truncated: rows.length > limit };
}

/** Other open jobs that use the same people or machines on the same days. A warning, not a block. */
export async function conflicts(q: z.output<typeof v.conflictQuery>) {
  const equipmentIds = q.equipmentIds?.split(',').map((x) => BigInt(x)) ?? [];
  const or: Prisma.TestJobWhereInput[] = [];
  if (q.engineerId) or.push({ engineerId: BigInt(q.engineerId) });
  if (equipmentIds.length) or.push({ equipment: { some: { equipmentId: { in: equipmentIds }, deletedAt: null } } });
  if (!or.length) return [];
  const rows = await prisma.testJob.findMany({
    where: {
      ...overlapping(q.from, q.to), status: { in: policy.OPEN_JOB_STATUSES }, OR: or,
      NOT: q.excludeJobId ? { id: BigInt(q.excludeJobId) } : undefined,
    },
    include: listInclude, orderBy: { plannedStart: 'asc' }, take: 20,
  });
  return rows.map(toJobRowDto);
}

const engineerWhere: Prisma.UserWhereInput = {
  deletedAt: null, status: 'ACTIVE', role: { permissions: { some: { permission: { code: 'results.enter' } } } },
};

export async function engineers() {
  const rows = await prisma.user.findMany({ where: engineerWhere, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true } });
  return rows.map((u) => ({ id: Number(u.id), fullName: u.fullName }));
}

/** Samples that can be tested and templates that are ready for use. */
export async function formOptions() {
  const [samples, templates] = await Promise.all([
    prisma.sample.findMany({
      where: { deletedAt: null, status: { in: policy.TESTABLE_SAMPLE_STATUSES }, request: { is: { deletedAt: null } } },
      include: { request: { select: { requestNumber: true, testsRequired: true } } }, orderBy: { id: 'desc' }, take: 500,
    }),
    prisma.testTemplate.findMany({
      where: { deletedAt: null, status: 'ACTIVE' }, orderBy: { code: 'asc' },
      select: { id: true, code: true, revision: true, name: true },
    }),
  ]);
  return {
    samples: samples.map((s) => ({
      id: Number(s.id), sampleCode: s.sampleCode, description: s.description,
      requestNumber: s.request.requestNumber, testsRequired: s.request.testsRequired,
    })),
    templates: templates.map((t) => ({ id: Number(t.id), code: t.code, revision: t.revision, name: t.name })),
  };
}

export async function getJob(actor: AuthUser, id: number) {
  return toJobDetailDto(await loadJob(prisma, id), actor);
}

export async function requireEngineer(db: Db, id: number) {
  if (!(await db.user.findFirst({ where: { ...engineerWhere, id: BigInt(id) }, select: { id: true } }))) {
    throw badRequest('The selected engineer is not an active user who can perform tests');
  }
}

/**
 * Checks every machine against the given day and returns the certificate details to keep.
 * Machines are locked in ID order so that two jobs cannot deadlock.
 */
export interface Snapshot {
  equipmentId: bigint; equipmentCode: string; calibrationRequired: boolean; certificateNumber: string | null;
  calibrationDate: Date | null; calibrationDueDate: Date | null;
}

export async function equipmentSnapshots(db: Db, ids: number[], onDate: string) {
  const out: Snapshot[] = [];
  for (const id of [...ids].sort((a, b) => a - b)) {
    const machine = await assertEquipmentUsable(db, id, onDate);
    const certificate = await db.equipmentCalibration.findFirst({
      where: { equipmentId: BigInt(id), voidedAt: null }, orderBy: [{ calibrationDate: 'desc' }, { id: 'desc' }],
    });
    out.push({
      equipmentId: BigInt(id), equipmentCode: machine.equipmentCode,
      calibrationRequired: machine.calibrationRequired,
      certificateNumber: certificate?.certificateNumber ?? null,
      calibrationDate: certificate?.calibrationDate ?? null,
      calibrationDueDate: certificate?.nextDueDate ?? null,
    });
  }
  return out;
}

const linkData = (jobId: bigint, s: Snapshot) => ({
  jobId, equipmentId: s.equipmentId, certificateNumber: s.certificateNumber,
  calibrationDate: s.calibrationDate, calibrationDueDate: s.calibrationDueDate,
});

const planSummary = (engineer: string, start: string, end: string, codes: string[]) =>
  `${start} to ${end}; engineer: ${engineer}; equipment: ${codes.join(', ') || 'none'}`;

const auditView = async (db: Db, id: bigint) => toJobRowDto(await loadJob(db, Number(id)));

export async function createJob(actor: AuthUser, input: z.output<typeof v.createJobSchema>, meta: RequestMeta) {
  return prisma.$transaction(async (db) => {
    const first = await db.sample.findFirst({ where: { id: BigInt(input.sampleId), deletedAt: null } });
    if (!first) throw notFound('Sample');
    // Same lock order as sample changes, so the sample cannot be returned while the job is created.
    await lockRequest(db, actor, Number(first.requestId));
    const sample = await db.sample.findFirstOrThrow({ where: { id: first.id, deletedAt: null } });
    if (!policy.TESTABLE_SAMPLE_STATUSES.includes(sample.status)) {
      throw conflict('Only a received or stored sample can be scheduled for testing');
    }
    const locked = await db.$queryRaw<{ status: string }[]>`
      SELECT status FROM test_templates WHERE id = ${BigInt(input.templateId)} AND deleted_at IS NULL FOR SHARE`;
    if (locked[0]?.status !== 'ACTIVE') throw badRequest('Choose an active test plan');
    const template = await db.testTemplate.findFirstOrThrow({
      where: { id: BigInt(input.templateId) }, include: { parameters: { orderBy: { sortOrder: 'asc' } } },
    });
    await requireEngineer(db, input.engineerId);
    // The machine must stay in calibration until the planned end of the test.
    const machines = await equipmentSnapshots(db, input.equipmentIds, input.plannedEnd);

    const year = Number(todayInIndia().slice(0, 4));
    const [counter] = await db.$queryRaw<{ last_number: number }[]>`
      INSERT INTO test_job_counters (year, last_number) VALUES (${year}, 1)
      ON CONFLICT (year) DO UPDATE SET last_number = test_job_counters.last_number + 1
      RETURNING last_number`;

    const hasRows = template.parameters.some((p) => p.scope === 'ROW');
    const job = await db.testJob.create({
      data: {
        jobNumber: policy.formatJobNumber(year, counter.last_number),
        sampleId: sample.id, templateId: template.id, engineerId: BigInt(input.engineerId),
        plannedStart: toDbDate(input.plannedStart)!, plannedEnd: toDbDate(input.plannedEnd)!,
        instructions: input.instructions || null, createdBy: BigInt(actor.id),
        rowLabels: hasRows ? (template.defaultRows ? template.defaultRows.split('\n') : ['1']) : [],
      },
    });
    await db.testParameter.createMany({
      data: template.parameters.map(({ id: _id, templateId: _t, createdAt: _c, updatedAt: _u, ...p }) => ({ ...p, jobId: job.id })),
    });
    if (machines.length) await db.testJobEquipment.createMany({ data: machines.map((m) => linkData(job.id, m)) });
    const out = await auditView(db, job.id);
    await addEvent(db, job.id, actor, 'CREATED',
      planSummary(out.engineerName, input.plannedStart, input.plannedEnd, machines.map((m) => m.equipmentCode)));
    await jobEngineerEvent(db, actor.id, 'TEST_ASSIGNED', job, input.engineerId);
    await auditJob(db, meta, actor, 'CREATE', job.id, undefined, out);
    return { id: out.id, jobNumber: out.jobNumber };
  }, { timeout: 20_000 });
}

export async function updateJob(actor: AuthUser, id: number, input: z.output<typeof v.updateJobSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id, input.version);
    requireAction(job, actor, 'edit');
    await requireEngineer(db, input.engineerId);
    const before = toJobRowDto(job);
    const kept = new Set(job.equipment.map((e) => Number(e.equipmentId)));
    const added = input.equipmentIds.filter((x) => !kept.has(x));
    // Every selected machine is checked again, because the end date may have moved.
    const machines = await equipmentSnapshots(db, input.equipmentIds, input.plannedEnd);
    await db.testJobEquipment.updateMany({
      where: { jobId: job.id, deletedAt: null, equipmentId: { notIn: input.equipmentIds.map((x) => BigInt(x)) } },
      data: { deletedAt: new Date() },
    });
    // Machines already on the job keep the certificate recorded when they were used.
    const fresh = machines.filter((m) => added.includes(Number(m.equipmentId)));
    if (fresh.length) await db.testJobEquipment.createMany({ data: fresh.map((m) => linkData(job.id, m)) });
    await touch(db, job.id, {
      engineerId: BigInt(input.engineerId), plannedStart: toDbDate(input.plannedStart)!,
      plannedEnd: toDbDate(input.plannedEnd)!, instructions: input.instructions || null,
    });
    const after = await auditView(db, job.id);
    await addEvent(db, job.id, actor, 'RESCHEDULED', planSummary(after.engineerName, after.plannedStart, after.plannedEnd,
      after.equipment.map((e) => e.equipmentCode)));
    if (Number(job.engineerId) !== input.engineerId) {
      await jobEngineerEvent(db, actor.id, 'TEST_ASSIGNED', job, input.engineerId);
      await jobEngineerEvent(db, actor.id, 'TEST_UNASSIGNED', job, Number(job.engineerId));
    }
    await auditJob(db, meta, actor, 'UPDATE', job.id, before, after);
  }, { timeout: 20_000 });
}

export async function cancelJob(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id, version);
    requireAction(job, actor, 'cancel');
    await touch(db, job.id, { status: 'CANCELLED', cancelReason: reason });
    await addEvent(db, job.id, actor, 'CANCELLED', reason);
    await jobEngineerEvent(db, actor.id, 'TEST_CANCELLED', job, Number(job.engineerId));
    await auditJob(db, meta, actor, 'STATUS_CHANGE', job.id, { status: job.status }, { status: 'CANCELLED', reason });
  });
}

/** A submitted job can be returned for correction unless a report that is being signed or was issued uses it. */
export async function reopenJob(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id, version);
    requireAction(job, actor, 'reopen');
    // A report under review or beyond relies on these results.
    const report = await db.reportJob.findFirst({
      where: { jobId: job.id, deletedAt: null, report: { is: { deletedAt: null, status: { notIn: ['DRAFT', 'REVISED', 'CANCELLED'] } } } },
      select: { report: { select: { reportNumber: true } } },
    });
    if (report) {
      throw conflict(`Report ${report.report.reportNumber} uses these results. Return it for correction, start a revision of it, or cancel it first.`);
    }
    await touch(db, job.id, { status: 'IN_PROGRESS', submittedAt: null, submittedBy: null });
    await addEvent(db, job.id, actor, 'REOPENED', reason);
    await jobEngineerEvent(db, actor.id, 'TEST_REOPENED', job, Number(job.engineerId));
    await auditJob(db, meta, actor, 'STATUS_CHANGE', job.id,
      { status: 'SUBMITTED', verdict: job.verdict, submittedBy: job.submitter?.fullName }, { status: 'IN_PROGRESS', reason });
  });
}

export async function deleteJob(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id, version);
    requireAction(job, actor, 'remove');
    // Work that has been done is evidence: such a job can be cancelled but not deleted.
    if (job.startedAt) throw conflict('A job whose test was started cannot be deleted');
    if (await db.reportJob.count({
      where: { jobId: job.id, deletedAt: null, report: { is: { deletedAt: null, status: { not: 'CANCELLED' } } } },
    })) {
      throw conflict('A report includes this job. Remove the job from the report first.');
    }
    await touch(db, job.id, { deletedAt: new Date() });
    await addEvent(db, job.id, actor, 'DELETED', reason);
    await auditJob(db, meta, actor, 'DELETE', job.id, toJobRowDto(job), { reason });
  });
}
