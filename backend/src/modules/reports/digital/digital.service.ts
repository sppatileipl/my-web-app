/** Preview and generation of digital reports. A generated PDF becomes an immutable revision. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { prisma } from '../../../lib/prisma';
import { badRequest, conflict } from '../../../lib/errors';
import { AuthUser, RequestMeta } from '../../../lib/context';
import { filePath } from '../../requests/upload';
import { addEvent, auditReport, FullReport, loadReport, lockReport, requireAction, touch } from '../reports.repository';
import { lockJobs } from '../reports.service';
import { buildReportData, sha256 } from './report-data';
import { branding, renderPdf } from './report-pdf';
import { fingerprint, MAX_PHOTO_BYTES, MAX_PHOTOS } from './report-rules';
import { ReportData } from './report-types';
import { loadReportTexts } from '../../settings/settings.service';

/** A PDF must never show partial results. */
function requireFinishedJobs(report: FullReport) {
  if (!report.jobs.length) throw badRequest('Link at least one test job to the report');
  const open = report.jobs.filter((l) => l.job.status !== 'SUBMITTED').map((l) => l.job.jobNumber);
  if (open.length) throw badRequest(`Results are not submitted for: ${open.join(', ')}`);
}

/** Reads the photographs and checks that each is still the file that was uploaded. */
export async function loadPhotos(data: ReportData) {
  const wanted = data.jobs.flatMap((j) => j.photos);
  if (wanted.length > MAX_PHOTOS || wanted.reduce((s, p) => s + p.sizeBytes, 0) > MAX_PHOTO_BYTES) {
    throw badRequest(`Too many or too large photographs: at most ${MAX_PHOTOS} and ${MAX_PHOTO_BYTES / 1024 / 1024} MB`);
  }
  const photos = new Map<number, string>();
  for (const photo of wanted) {
    const row = await prisma.resultAttachment.findFirstOrThrow({ where: { id: BigInt(photo.id) } });
    const content = await fs.promises.readFile(filePath(row.storedName)).catch(() => null);
    if (!content || sha256(content) !== photo.sha256) {
      throw conflict(`The stored photograph ${photo.name} is missing or has changed`);
    }
    photos.set(photo.id, `data:${row.mimeType};base64,${content.toString('base64')}`);
  }
  return photos;
}

async function render(report: FullReport, revisionLabel: string) {
  requireFinishedJobs(report);
  const data = await buildReportData(prisma, report);
  const texts = await loadReportTexts();
  const pdf = await renderPdf(data, { branding: branding(texts), revisionLabel, photos: await loadPhotos(data) });
  return { data, texts, pdf };
}

export async function preview(actor: AuthUser, id: number) {
  const report = await loadReport(prisma, id);
  requireAction(report, actor, 'generate');
  const { pdf } = await render(report, 'Preview');
  return { pdf, name: `${report.reportNumber}-preview.pdf` };
}

export async function generate(
  actor: AuthUser, id: number, input: { changeNote: string; version: number }, meta: RequestMeta,
) {
  const report = await loadReport(prisma, id);
  if (report.version !== input.version) throw conflict('Someone else changed this report. Reload the page and try again.');
  requireAction(report, actor, 'generate');
  const versionNo = report.currentVersion + 1;
  if (versionNo > 1 && input.changeNote.length < 3) throw badRequest('Say what changed in this revision');
  const changeNote = input.changeNote || 'First generation';

  // Printing is slow, so it happens before the transaction. The data is compared again inside it.
  const { data, texts, pdf } = await render(report, `Revision ${versionNo}`);
  const hash = fingerprint(data);
  const storedName = crypto.randomUUID();
  const originalName = `${report.reportNumber}-rev${versionNo}.pdf`;
  await fs.promises.writeFile(filePath(storedName), pdf, { flag: 'wx' });
  try {
    await prisma.$transaction(async (db) => {
      const locked = await lockReport(db, id, input.version);
      requireAction(locked, actor, 'generate');
      await lockJobs(db, locked.jobs.map((l) => l.jobId));
      const current = await loadReport(db, id);
      requireFinishedJobs(current);
      if (fingerprint(await buildReportData(db, current)) !== hash) {
        throw conflict('The report data changed while the PDF was being made. Try again.');
      }
      const revision = await db.reportVersion.create({
        data: {
          reportId: locked.id, versionNo, changeNote, uploadedBy: BigInt(actor.id), dataHash: hash,
          dataSnapshot: JSON.parse(JSON.stringify({ ...data, texts })),
        },
      });
      const file = { originalName, storedName, mimeType: 'application/pdf', sizeBytes: pdf.length, sha256: sha256(pdf) };
      await db.reportVersionFile.create({ data: { ...file, reportVersionId: revision.id } });
      await touch(db, locked.id, { currentVersion: versionNo });
      await addEvent(db, locked.id, actor, 'PDF_GENERATED', `Revision ${versionNo}: ${changeNote}`);
      await auditReport(db, meta, actor, 'ATTACH', locked.id, { revision: locked.currentVersion },
        { revision: versionNo, changeNote, generated: true, dataHash: hash, file: { name: originalName, sha256: file.sha256 } });
    }, { timeout: 30_000 });
  } catch (e) {
    await fs.promises.unlink(filePath(storedName)).catch(() => {});
    throw e;
  }
}
