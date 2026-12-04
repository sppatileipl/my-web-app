import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { Db, prisma } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { toDbDate } from '../equipment/equipment.repository';
import { lockRequest } from '../requests/requests.service';
import { todayInIndia } from '../requests/requests.policy';
import { engineers, requireEngineer } from '../testjobs/jobs.service';
import { reportForDepartment, reportPending, reportReturned } from '../notifications/events';
import * as policy from './reports.policy';
import * as v from './reports.validation';
import { isPdfOutdated } from './digital/report-data';
import { linkedJobs, toReportDetailDto, toReportRowDto } from './reports.dto';
import { addEvent, auditReport, FullReport, issuedVersionNo, listInclude, loadReport, lockReport, preparersOf, requireAction, touch } from './reports.repository';

const like = (value: string) => ({ contains: value, mode: 'insensitive' as const });

export async function listReports(actor: AuthUser, q: z.output<typeof v.reportListQuery>) {
  const and: Prisma.ReportWhereInput[] = [{ deletedAt: null }];
  if (q.status) and.push({ status: q.status });
  if (q.conclusion) and.push({ conclusion: q.conclusion });
  if (q.sampleId) and.push({ sampleId: BigInt(q.sampleId) });
  if (q.jobId) and.push({ jobs: { some: { jobId: BigInt(q.jobId), deletedAt: null } } });
  if (q.engineerId) and.push({ engineerId: BigInt(q.engineerId) });
  if (q.mine === 'true') and.push({ OR: [{ engineerId: BigInt(actor.id) }, { createdBy: BigInt(actor.id) }] });
  if (q.search) {
    and.push({
      OR: [
        { reportNumber: like(q.search) }, { labReference: like(q.search) }, { ulrNumber: like(q.search) },
        { title: like(q.search) }, { sample: { is: { sampleCode: like(q.search) } } },
        { request: { is: { requestNumber: like(q.search) } } },
      ],
    });
  }
  const where = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.report.findMany({
      where, include: listInclude, orderBy: [{ [q.sortBy]: q.sortDir }, { id: 'desc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.report.count({ where }),
  ]);
  return { data: rows.map(toReportRowDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function formOptions() {
  const [samples, people] = await Promise.all([
    prisma.sample.findMany({
      where: { deletedAt: null, request: { is: { deletedAt: null } } },
      include: { request: { select: { requestNumber: true } } }, orderBy: { id: 'desc' }, take: 500,
    }),
    engineers(),
  ]);
  return {
    samples: samples.map((s) => ({
      id: Number(s.id), sampleCode: s.sampleCode, description: s.description, requestNumber: s.request.requestNumber,
    })),
    engineers: people,
  };
}

/** Jobs of one sample that a report may cover. */
export async function sampleJobs(sampleId: number) {
  const rows = await prisma.testJob.findMany({
    where: { sampleId: BigInt(sampleId), deletedAt: null, status: { not: 'CANCELLED' } },
    include: { template: { select: { name: true } } }, orderBy: { id: 'asc' },
  });
  return rows.map((j) => ({
    id: Number(j.id), jobNumber: j.jobNumber, testName: j.template.name, status: j.status, verdict: j.verdict,
  }));
}

/** Failed tests of the same sample that the report leaves out. The reviewer must see them. */
export async function unlinkedFailedJobs(db: Db, r: FullReport) {
  const rows = await db.testJob.findMany({
    where: {
      sampleId: r.sampleId, deletedAt: null, status: 'SUBMITTED', verdict: 'FAIL',
      id: { notIn: r.jobs.map((l) => l.jobId) },
    },
    select: { jobNumber: true }, orderBy: { id: 'asc' },
  });
  return rows.map((j) => j.jobNumber);
}

export async function getReport(actor: AuthUser, id: number) {
  const report = await loadReport(prisma, id);
  return toReportDetailDto(report, actor, await unlinkedFailedJobs(prisma, report), await isPdfOutdated(prisma, report));
}

/** Locks the job rows in ID order, so that a job cannot be reopened while the report moves on. */
export async function lockJobs(db: Db, ids: bigint[]) {
  for (const id of [...ids].sort((a, b) => (a < b ? -1 : 1))) {
    await db.$queryRaw`SELECT id FROM test_jobs WHERE id = ${id} FOR SHARE`;
  }
}

async function requireJobsOfSample(db: Db, jobIds: number[], sampleId: bigint) {
  if (!jobIds.length) return;
  const wanted = jobIds.map((x) => BigInt(x));
  await lockJobs(db, wanted);
  const found = await db.testJob.count({
    where: { id: { in: wanted }, sampleId, deletedAt: null, status: { not: 'CANCELLED' } },
  });
  if (found !== jobIds.length) throw badRequest('A selected job does not belong to this sample, or was cancelled');
}

/** The certificate that was current on the report date is kept with the report. */
async function equipmentLink(db: Db, reportId: bigint, equipmentId: number, reportDate: string) {
  const machine = await db.equipment.findFirst({ where: { id: BigInt(equipmentId), deletedAt: null } });
  if (!machine) throw badRequest('Selected equipment was not found');
  const certificate = await db.equipmentCalibration.findFirst({
    where: { equipmentId: machine.id, voidedAt: null, calibrationDate: { lte: toDbDate(reportDate)! } },
    orderBy: [{ calibrationDate: 'desc' }, { id: 'desc' }],
  });
  return {
    reportId, equipmentId: machine.id, certificateNumber: certificate?.certificateNumber ?? null,
    calibrationDueDate: certificate?.nextDueDate ?? null,
  };
}

type Fields = Omit<z.output<typeof v.updateReportSchema>, 'version'>;

const columns = (input: Fields) => ({
  engineerId: BigInt(input.engineerId), title: input.title, labReference: input.labReference,
  ulrNumber: input.ulrNumber, reportDate: toDbDate(input.reportDate)!, conclusion: input.conclusion,
  remarks: input.remarks, customerDetails: input.customerDetails, productCode: input.productCode,
  productGroup: input.productGroup, specification: input.specification, environment: input.environment,
  statement: input.statement, includePhotos: input.includePhotos, printFormat: input.printFormat,
});

async function requireFreeReference(db: Db, reference: string | null, exceptId?: bigint) {
  if (!reference) return;
  const other = await db.report.findFirst({
    where: {
      labReference: { equals: reference, mode: 'insensitive' }, deletedAt: null, status: { not: 'CANCELLED' },
      id: exceptId ? { not: exceptId } : undefined,
    },
    select: { reportNumber: true },
  });
  if (other) throw conflict(`This laboratory report number is already used by ${other.reportNumber}`);
}

/** What is written to the audit log. */
const snapshot = async (db: Db, id: bigint) => {
  const r = await loadReport(db, Number(id));
  return {
    ...toReportRowDto(r), ulrNumber: r.ulrNumber, remarks: r.remarks,
    customerDetails: r.customerDetails, productCode: r.productCode, productGroup: r.productGroup,
    specification: r.specification, environment: r.environment, statement: r.statement, includePhotos: r.includePhotos,
    jobs: r.jobs.map((l) => l.job.jobNumber), equipment: r.equipment.map((e) => e.equipment.equipmentCode),
  };
};

export async function createReport(actor: AuthUser, input: z.output<typeof v.createReportSchema>, meta: RequestMeta) {
  return prisma.$transaction(async (db) => {
    const first = await db.sample.findFirst({ where: { id: BigInt(input.sampleId), deletedAt: null } });
    if (!first) throw notFound('Sample');
    // Same lock order as sample changes, so the sample cannot be deleted meanwhile.
    await lockRequest(db, actor, Number(first.requestId));
    const sample = await db.sample.findFirst({ where: { id: first.id, deletedAt: null } });
    if (!sample) throw notFound('Sample');
    await requireEngineer(db, input.engineerId);
    await requireFreeReference(db, input.labReference);
    await requireJobsOfSample(db, input.jobIds, sample.id);

    const year = Number(todayInIndia().slice(0, 4));
    const [counter] = await db.$queryRaw<{ last_number: number }[]>`
      INSERT INTO report_counters (year, last_number) VALUES (${year}, 1)
      ON CONFLICT (year) DO UPDATE SET last_number = report_counters.last_number + 1
      RETURNING last_number`;
    const report = await db.report.create({
      data: {
        ...columns(input), reportNumber: policy.formatReportNumber(year, counter.last_number),
        requestId: sample.requestId, sampleId: sample.id, createdBy: BigInt(actor.id), source: input.source,
      },
    });
    for (const jobId of input.jobIds) await db.reportJob.create({ data: { reportId: report.id, jobId: BigInt(jobId) } });
    for (const equipmentId of input.equipmentIds) {
      await db.reportEquipment.create({ data: await equipmentLink(db, report.id, equipmentId, input.reportDate) });
    }
    const after = await snapshot(db, report.id);
    await addEvent(db, report.id, actor, 'CREATED', input.title);
    await auditReport(db, meta, actor, 'CREATE', report.id, undefined, after);
    return { id: after.id, reportNumber: after.reportNumber };
  }, { timeout: 20_000 });
}

export async function updateReport(actor: AuthUser, id: number, input: z.output<typeof v.updateReportSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const report = await lockReport(db, id, input.version);
    requireAction(report, actor, 'edit');
    if (Number(report.engineerId) !== input.engineerId) await requireEngineer(db, input.engineerId);
    await requireFreeReference(db, input.labReference, report.id);
    await requireJobsOfSample(db, input.jobIds, report.sampleId);
    const before = await snapshot(db, report.id);

    const now = new Date();
    await db.reportJob.updateMany({
      where: { reportId: report.id, deletedAt: null, jobId: { notIn: input.jobIds.map((x) => BigInt(x)) } },
      data: { deletedAt: now },
    });
    const linked = new Set(report.jobs.map((l) => Number(l.jobId)));
    for (const jobId of input.jobIds.filter((x) => !linked.has(x))) {
      await db.reportJob.create({ data: { reportId: report.id, jobId: BigInt(jobId) } });
    }
    // Extra equipment is read again, because the certificate depends on the report date.
    await db.reportEquipment.updateMany({ where: { reportId: report.id, deletedAt: null }, data: { deletedAt: now } });
    for (const equipmentId of input.equipmentIds) {
      await db.reportEquipment.create({ data: await equipmentLink(db, report.id, equipmentId, input.reportDate) });
    }
    await touch(db, report.id, columns(input));
    await addEvent(db, report.id, actor, 'EDITED');
    await auditReport(db, meta, actor, 'UPDATE', report.id, before, await snapshot(db, report.id));
  }, { timeout: 20_000 });
}

export async function submitReport(actor: AuthUser, id: number, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    await lockReport(db, id, version);
    const first = await loadReport(db, id);
    await lockJobs(db, first.jobs.map((l) => l.jobId));
    // Read again: job states are now fixed until this transaction ends.
    const report = await loadReport(db, id);
    requireAction(report, actor, 'submit');
    const blockers = policy.submitBlockers({
      currentVersion: report.currentVersion, conclusion: report.conclusion, remarks: report.remarks,
      jobs: linkedJobs(report), source: report.source, printFormat: report.printFormat, ulrNumber: report.ulrNumber,
      pdfOutdated: await isPdfOutdated(db, report),
      issuedVersionNo: issuedVersionNo(report),
    });
    if (blockers.length) throw badRequest(blockers.join('. '));
    const now = new Date();
    await touch(db, report.id, {
      status: 'UNDER_REVIEW', submittedAt: now, submittedBy: BigInt(actor.id),
      firstSubmittedAt: report.firstSubmittedAt ?? now, returnReason: null,
    });
    await addEvent(db, report.id, actor, 'SUBMITTED', `Revision ${report.currentVersion}; conclusion ${report.conclusion}`);
    await reportPending(db, actor.id, report, 'REPORT_APPROVAL_PENDING', [...preparersOf(report), actor.id]);
    await auditReport(db, meta, actor, 'STATUS_CHANGE', report.id, { status: report.status },
      { status: 'UNDER_REVIEW', revision: report.currentVersion, conclusion: report.conclusion,
        unlinkedFailedJobs: await unlinkedFailedJobs(db, report) });
  });
}

/** Cleared whenever a report goes back for changes: it must be reviewed and approved again by the Lab Manager. */
const unsigned = { reviewedAt: null, reviewedBy: null, approvedAt: null, approvedBy: null };

export async function returnReport(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const report = await lockReport(db, id, version);
    requireAction(report, actor, 'returnToDraft');
    // A report that was issued before stays marked as under revision.
    const status = report.issueCount > 0 ? 'REVISED' : 'DRAFT';
    await touch(db, report.id, { ...unsigned, status, submittedAt: null, submittedBy: null, returnReason: reason });
    await addEvent(db, report.id, actor, 'RETURNED', reason);
    await reportReturned(db, actor.id, report, preparersOf(report));
    await auditReport(db, meta, actor, 'STATUS_CHANGE', report.id,
      { status: report.status, submittedBy: report.submitter?.fullName, reviewedBy: report.reviewer?.fullName,
        approvedBy: report.approver?.fullName }, { status, reason });
  });
}

export async function approveReport(
  actor: AuthUser, id: number, input: { comment: string; version: number }, meta: RequestMeta,
) {
  await prisma.$transaction(async (db) => {
    const report = await lockReport(db, id, input.version);
    requireAction(report, actor, 'approve');
    const now = new Date();
    // Approving includes the review, so the approver is also recorded as the reviewer. A report
    // reviewed before this rule keeps its first reviewer. The database takes the two steps separately.
    if (report.reviewedBy === null) await touch(db, report.id, { reviewedAt: now, reviewedBy: BigInt(actor.id) });
    await touch(db, report.id, { status: 'APPROVED', approvedAt: now, approvedBy: BigInt(actor.id) });
    await addEvent(db, report.id, actor, 'APPROVED', input.comment || null);
    await reportPending(db, actor.id, report, 'REPORT_ISSUE_PENDING', []);
    await auditReport(db, meta, actor, 'APPROVAL', report.id, { status: 'UNDER_REVIEW' },
      { status: 'APPROVED', revision: report.currentVersion, comment: input.comment });
  });
}

/** Starts a revision of an issued report. The issued copy stays as it is. */
export async function reviseReport(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const report = await lockReport(db, id, version);
    requireAction(report, actor, 'revise');
    await touch(db, report.id, {
      ...unsigned, status: 'REVISED', revisionReason: reason, submittedAt: null, submittedBy: null, returnReason: null,
    });
    await addEvent(db, report.id, actor, 'REVISION_STARTED', reason);
    await reportForDepartment(db, actor.id, report, 'REPORT_REVISING');
    await auditReport(db, meta, actor, 'STATUS_CHANGE', report.id,
      { status: 'ISSUED', issueNo: report.issueCount }, { status: 'REVISED', reason });
  });
}

export async function cancelReport(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const report = await lockReport(db, id, version);
    requireAction(report, actor, 'cancel');
    await touch(db, report.id, { status: 'CANCELLED', cancelReason: reason });
    await addEvent(db, report.id, actor, 'CANCELLED', reason);
    if (report.issueCount > 0) await reportForDepartment(db, actor.id, report, 'REPORT_WITHDRAWN');
    await auditReport(db, meta, actor, 'STATUS_CHANGE', report.id, { status: report.status }, { status: 'CANCELLED', reason });
  });
}

export async function deleteReport(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const report = await lockReport(db, id, version);
    requireAction(report, actor, 'remove');
    const before = await snapshot(db, report.id);
    await touch(db, report.id, { deletedAt: new Date() });
    await addEvent(db, report.id, actor, 'DELETED', reason);
    await auditReport(db, meta, actor, 'DELETE', report.id, before, { reason });
  });
}
