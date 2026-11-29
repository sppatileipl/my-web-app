/** Report revisions. A revision and its files are never changed or removed. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { prisma } from '../../lib/prisma';
import { badRequest, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { extensionOf, FILE_TYPES, safeFileName } from '../requests/file-rules';
import { filePath, removeFiles } from '../requests/upload';
import { parse } from '../../lib/http';
import { REPORT_EXTENSIONS } from './reports.policy';
import { revisionSchema } from './reports.validation';
import { addEvent, auditReport, loadReport, lockReport, requireAction, touch } from './reports.repository';

/** Checked before the upload is accepted, so unauthorised callers cannot write to disk. */
export async function assertMayUpload(actor: AuthUser, id: number) {
  requireAction(await loadReport(prisma, id), actor, 'upload');
}

export async function addRevision(
  actor: AuthUser, id: number, files: Express.Multer.File[], body: unknown, meta: RequestMeta,
) {
  try {
    // Validated here, so that uploaded files are removed when the text fields are wrong.
    const input = parse(revisionSchema, body);
    if (!files.length) throw badRequest('Choose at least one file');
    const prepared: { originalName: string; storedName: string; mimeType: string; sizeBytes: number; sha256: string }[] = [];
    for (const file of files) {
      const originalName = safeFileName(file.originalname);
      const extension = extensionOf(originalName);
      const type = FILE_TYPES[extension];
      const content = await fs.promises.readFile(file.path);
      if (!content.length) throw badRequest(`${originalName} is empty`);
      if (!REPORT_EXTENSIONS.includes(extension) || !type || !type.matches(content)) {
        throw badRequest(`${originalName}: upload a PDF, Word, Excel or image file whose content matches its extension`);
      }
      prepared.push({
        originalName, storedName: file.filename, mimeType: type.mime, sizeBytes: content.length,
        sha256: crypto.createHash('sha256').update(content).digest('hex'),
      });
    }
    await prisma.$transaction(async (db) => {
      const report = await lockReport(db, id, input.version);
      requireAction(report, actor, 'upload');
      const versionNo = report.currentVersion + 1;
      if (versionNo > 1 && input.changeNote.length < 3) throw badRequest('Say what changed in this revision');
      const changeNote = input.changeNote || 'First upload';
      const revision = await db.reportVersion.create({
        data: { reportId: report.id, versionNo, changeNote, uploadedBy: BigInt(actor.id) },
      });
      // Files go in before current_version moves, which the database trigger relies on.
      await db.reportVersionFile.createMany({ data: prepared.map((p) => ({ ...p, reportVersionId: revision.id })) });
      await touch(db, report.id, { currentVersion: versionNo });
      await addEvent(db, report.id, actor, 'REVISION_ADDED', `Revision ${versionNo}: ${changeNote}`);
      await auditReport(db, meta, actor, 'ATTACH', report.id, { revision: report.currentVersion }, {
        revision: versionNo, changeNote,
        files: prepared.map((p) => ({ name: p.originalName, size: p.sizeBytes, sha256: p.sha256 })),
      });
    });
  } catch (e) {
    await removeFiles(files);
    throw e;
  }
}

export async function getFile(id: number, fileId: number) {
  const report = await loadReport(prisma, id);
  const revision = report.revisions.find((r) => r.files.some((f) => Number(f.id) === fileId));
  const file = revision?.files.find((f) => Number(f.id) === fileId);
  if (!file) throw notFound('Report file');
  const path = filePath(file.storedName);
  if (!fs.existsSync(path)) throw notFound('Stored file');
  return { path, name: file.originalName, mimeType: file.mimeType };
}
