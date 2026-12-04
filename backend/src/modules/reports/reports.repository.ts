import { Prisma } from '@prisma/client';
import { Db } from '../../lib/prisma';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import * as policy from './reports.policy';

const person = { select: { fullName: true } } as const;

export const listInclude = {
  sample: { select: { sampleCode: true, description: true } },
  request: { select: { requestNumber: true, departmentId: true } },
  engineer: person,
} satisfies Prisma.ReportInclude;

export const detailInclude = {
  ...listInclude,
  creator: person,
  submitter: person,
  jobs: {
    where: { deletedAt: null }, orderBy: { jobId: 'asc' },
    include: {
      job: {
        include: {
          template: { select: { code: true, name: true } },
          engineer: person,
          equipment: { where: { deletedAt: null }, include: { equipment: { select: { equipmentCode: true, name: true } } } },
        },
      },
    },
  },
  equipment: {
    where: { deletedAt: null }, orderBy: { id: 'asc' },
    include: { equipment: { select: { equipmentCode: true, name: true } } },
  },
  revisions: { orderBy: { versionNo: 'desc' }, include: { uploader: person, files: { orderBy: { id: 'asc' } } } },
  reviewer: person,
  approver: person,
  issues: {
    orderBy: { issueNo: 'desc' },
    include: { reviewer: person, approver: person, issuer: person, version: { select: { versionNo: true } } },
  },
  events: { orderBy: { id: 'desc' }, include: { performer: person } },
} satisfies Prisma.ReportInclude;

export type ReportRow = Prisma.ReportGetPayload<{ include: typeof listInclude }>;
export type FullReport = Prisma.ReportGetPayload<{ include: typeof detailInclude }>;

export async function loadReport(db: Db, id: number): Promise<FullReport> {
  const row = await db.report.findFirst({ where: { id: BigInt(id), deletedAt: null }, include: detailInclude });
  if (!row) throw notFound('Report');
  return row;
}

/** Locks the report row until the transaction ends, then reads it. */
export async function lockReport(db: Db, id: number, version?: number) {
  await db.$queryRaw`SELECT id FROM reports WHERE id = ${BigInt(id)} FOR UPDATE`;
  const report = await loadReport(db, id);
  if (version !== undefined && report.version !== version) {
    throw conflict('Someone else changed this report. Reload the page and try again.');
  }
  return report;
}

export const factsOf = (r: FullReport): policy.ReportFacts => ({
  status: r.status, engineerId: Number(r.engineerId), createdBy: Number(r.createdBy),
  currentVersion: r.currentVersion, everSubmitted: r.firstSubmittedAt !== null, source: r.source,
  preparerIds: [
    ...(r.submittedBy === null ? [] : [Number(r.submittedBy)]),
    ...r.jobs.map((l) => Number(l.job.engineerId)),
    ...r.revisions.map((v) => Number(v.uploadedBy)),
  ],
});

/** People who may not approve this report. */
export const preparersOf = (r: FullReport) => {
  const f = factsOf(r);
  return [...new Set([f.createdBy, f.engineerId, ...(f.preparerIds ?? [])])];
};

export const actionsFor = (r: FullReport, actor: AuthUser) => policy.reportActions(factsOf(r), actor);

/** Revision number of the latest issue, while a revision of it is being prepared. */
export const issuedVersionNo = (r: FullReport) => r.issues[0]?.version.versionNo ?? null;

export function requireAction(r: FullReport, actor: AuthUser, action: keyof ReturnType<typeof policy.reportActions>) {
  if (actionsFor(r, actor)[action]) return;
  if (action === 'approve' && r.status === 'UNDER_REVIEW') {
    const duty = policy.dutyConflict(factsOf(r), actor.id);
    if (duty) throw forbidden('You helped to prepare this report. Another person must approve it.');
  }
  const own = Number(r.engineerId) === actor.id || Number(r.createdBy) === actor.id;
  if (action === 'upload' && r.source === 'DIGITAL') {
    throw conflict('Files cannot be uploaded to a digital report. Generate a PDF instead.');
  }
  if (action === 'generate' && r.source !== 'DIGITAL') throw conflict('PDF generation is only for digital reports');
  if (['edit', 'upload', 'generate', 'submit'].includes(action) && !own && !actor.permissions.includes('reports.manage_all')) {
    throw forbidden('This report belongs to another engineer');
  }
  throw conflict('This action is not possible in the present state of the report. Reload the page.');
}

export const addEvent = (db: Db, reportId: bigint, actor: AuthUser, eventType: string, details: string | null = null) =>
  db.reportEvent.create({
    data: { reportId, eventType, details: details?.slice(0, 1000) ?? null, performedBy: BigInt(actor.id) },
  });

export const auditReport = (db: Db, meta: RequestMeta, actor: AuthUser, action: string, id: number | bigint,
  oldValue?: unknown, newValue?: unknown) =>
  writeAudit(db, meta, { userId: actor.id, action, entityType: 'report', entityId: Number(id), oldValue, newValue });

/** Every change raises the version, so a stale screen cannot overwrite newer work. */
export const touch = (db: Db, id: bigint, data: Prisma.ReportUncheckedUpdateInput = {}) =>
  db.report.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
