/**
 * Issued reports for the requesting department. Everything shown comes from the issue record, never from the
 * live report, so that unapproved changes of a revision are not disclosed.
 */
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { conflict, notFound } from '../../lib/errors';
import { AuthUser } from '../../lib/context';
import { visibleRequestWhere } from '../samples/samples.service';
import { FILE_TYPES, extensionOf } from '../requests/file-rules';
import { issuedState } from './issued.policy';
import { issuedListQuery } from './reports.validation';
import { verifiedFile } from './stored-file';

const include = {
  request: { select: { requestNumber: true } },
  sample: { select: { sampleCode: true } },
  issues: {
    orderBy: { issueNo: 'desc' }, take: 1,
    include: {
      approver: { select: { fullName: true } },
      version: { include: { files: { orderBy: { id: 'asc' } } } },
    },
  },
} satisfies Prisma.ReportInclude;

/** A report is listed when it was issued and its test request is visible to the user. */
const scope = (actor: AuthUser): Prisma.ReportWhereInput =>
  ({ deletedAt: null, issueCount: { gt: 0 }, request: { is: visibleRequestWhere(actor) } });

export async function listIssued(actor: AuthUser, q: z.output<typeof issuedListQuery>) {
  const like = { contains: q.search, mode: 'insensitive' as const };
  const where: Prisma.ReportWhereInput = {
    AND: [
      scope(actor),
      ...(q.requestId ? [{ requestId: BigInt(q.requestId) }] : []),
      ...(q.search ? [{
        OR: [
          { reportNumber: like }, { request: { is: { requestNumber: like } } }, { sample: { is: { sampleCode: like } } },
          { issues: { some: { title: like } } },
        ],
      }] : []),
    ],
  };
  const [rows, total] = await Promise.all([
    prisma.report.findMany({
      where, include, orderBy: { id: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.report.count({ where }),
  ]);
  return {
    data: rows.map((r) => {
      const issue = r.issues[0];
      const state = issuedState(r.status);
      const files = issue.storedName
        ? [{ id: Number(issue.id), name: issue.originalName!, sizeBytes: issue.sizeBytes! }]
        : issue.version.files.map((f) => ({ id: Number(f.id), name: f.originalName, sizeBytes: f.sizeBytes }));
      return {
        id: Number(r.id), reportNumber: r.reportNumber, requestNumber: r.request.requestNumber,
        sampleCode: r.sample.sampleCode, title: issue.title, conclusion: issue.conclusion, issueNo: issue.issueNo,
        issuedAt: issue.issuedAt, approvedBy: issue.approver.fullName, revisionReason: issue.reason, state,
        withdrawnReason: state === 'WITHDRAWN' ? r.cancelReason : null,
        files: state === 'WITHDRAWN' ? [] : files,
      };
    }),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

/** Only files of the latest issue of a report that was not withdrawn. */
export async function getIssuedFile(actor: AuthUser, id: number, fileId: number) {
  const report = await prisma.report.findFirst({ where: { AND: [scope(actor), { id: BigInt(id) }] }, include });
  if (!report) throw notFound('Report');
  if (issuedState(report.status) === 'WITHDRAWN') throw conflict('This report was withdrawn');
  const issue = report.issues[0];
  const file = issue.storedName
    ? (Number(issue.id) === fileId
      ? { storedName: issue.storedName, originalName: issue.originalName!, sha256: issue.sha256! } : null)
    : issue.version.files.find((f) => Number(f.id) === fileId) ?? null;
  if (!file) throw notFound('Report file');
  const mimeType = FILE_TYPES[extensionOf(file.originalName)]?.mime ?? 'application/octet-stream';
  return { content: await verifiedFile(file), name: file.originalName, mimeType };
}
