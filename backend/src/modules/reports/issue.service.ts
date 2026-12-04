/** Issuing an approved report. A digital report gets its final PDF from the data that was reviewed. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { prisma } from '../../lib/prisma';
import { conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { reportForDepartment } from '../notifications/events';
import { todayInIndia } from '../requests/requests.policy';
import { filePath } from '../requests/upload';
import { loadPhotos } from './digital/digital.service';
import { sha256 } from './digital/report-data';
import { branding, renderPdf } from './digital/report-pdf';
import { loadReportTexts } from '../settings/settings.service';
import { ReportSnapshot } from './digital/report-types';
import { addEvent, auditReport, FullReport, loadReport, lockReport, requireAction, touch } from './reports.repository';
import { verifiedFile } from './stored-file';

const stale = () => conflict('Someone else changed this report. Reload the page and try again.');

async function signature(userId: bigint, signedAt: Date) {
  const user = await prisma.user.findFirstOrThrow({ where: { id: userId }, include: { role: { select: { name: true } } } });
  return { name: user.fullName, role: user.role.name, date: todayInIndia(signedAt) };
}

async function finalPdf(report: FullReport, snapshot: ReportSnapshot, issueNo: number, issuedAt: Date) {
  const previous = report.issues[0];
  const texts = snapshot.texts ?? (await loadReportTexts());
  return renderPdf(snapshot, {
    branding: branding(texts), revisionLabel: `Issue ${issueNo}`, photos: await loadPhotos(snapshot),
    issue: {
      issueNo, date: todayInIndia(issuedAt),
      reviewer: await signature(report.reviewedBy!, report.reviewedAt!),
      approver: await signature(report.approvedBy!, report.approvedAt!),
      revision: previous ? { reason: report.revisionReason!, replacesDate: todayInIndia(previous.issuedAt) } : null,
    },
  });
}

export async function issueReport(actor: AuthUser, id: number, version: number, meta: RequestMeta) {
  const report = await loadReport(prisma, id);
  if (report.version !== version) throw stale();
  requireAction(report, actor, 'issue');
  const revision = report.revisions.find((r) => r.versionNo === report.currentVersion);
  if (!revision) throw conflict('The approved revision was not found');
  for (const file of revision.files) await verifiedFile(file);

  const issueNo = report.issueCount + 1;
  const issuedAt = new Date();
  let file: { originalName: string; storedName: string; sizeBytes: number; sha256: string } | null = null;
  try {
    // Printing is slow, so it happens before the transaction. The version check below detects any change.
    if (report.source === 'DIGITAL') {
      if (!revision.dataSnapshot) throw conflict('The approved revision has no report data');
      const pdf = await finalPdf(report, revision.dataSnapshot as unknown as ReportSnapshot, issueNo, issuedAt);
      file = {
        originalName: `${report.reportNumber}-issue${issueNo}.pdf`, storedName: crypto.randomUUID(),
        sizeBytes: pdf.length, sha256: sha256(pdf),
      };
      await fs.promises.writeFile(filePath(file.storedName), pdf, { flag: 'wx' });
    }
    await prisma.$transaction(async (db) => {
      const locked = await lockReport(db, id, version);
      requireAction(locked, actor, 'issue');
      // The issue record goes in first: the database requires it before the status becomes Issued.
      await db.reportIssue.create({
        data: {
          reportId: locked.id, issueNo, reportVersionId: revision.id, title: locked.title,
          conclusion: locked.conclusion!, reason: issueNo > 1 ? locked.revisionReason : null,
          reviewedBy: locked.reviewedBy!, reviewedAt: locked.reviewedAt!,
          approvedBy: locked.approvedBy!, approvedAt: locked.approvedAt!,
          issuedBy: BigInt(actor.id), issuedAt, ...(file ?? {}),
        },
      });
      await touch(db, locked.id, { status: 'ISSUED', issueCount: issueNo, returnReason: null });
      await addEvent(db, locked.id, actor, 'ISSUED', `Issue ${issueNo} (revision ${revision.versionNo})`);
      await reportForDepartment(db, actor.id, locked, 'REPORT_ISSUED');
      await auditReport(db, meta, actor, 'STATUS_CHANGE', locked.id, { status: 'APPROVED' },
        { status: 'ISSUED', issueNo, revision: revision.versionNo, file: file && { name: file.originalName, sha256: file.sha256 } });
    }, { timeout: 20_000 });
  } catch (e) {
    if (file) await fs.promises.unlink(filePath(file.storedName)).catch(() => {});
    throw e;
  }
}

/** The final PDF of one issue of a digital report, for the laboratory. */
export async function getIssuePdf(id: number, issueId: number) {
  const report = await loadReport(prisma, id);
  const issue = report.issues.find((i) => Number(i.id) === issueId);
  if (!issue?.storedName) throw notFound('Issued PDF');
  const content = await verifiedFile({
    storedName: issue.storedName, originalName: issue.originalName!, sha256: issue.sha256!,
  });
  return { content, name: issue.originalName! };
}
