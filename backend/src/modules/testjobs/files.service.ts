/** Raw data, photos and documents attached to a test job. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { prisma } from '../../lib/prisma';
import { badRequest, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { extensionOf, FILE_TYPES, safeFileName } from '../requests/file-rules';
import { filePath, removeFiles } from '../requests/upload';
import * as policy from './jobs.policy';
import { addEvent, auditJob, loadJob, lockJob, requireAction, touch } from './jobs.repository';

/** Checked before the upload is accepted, so unauthorised callers cannot write to disk. */
export async function assertMayAttach(actor: AuthUser, id: number) {
  requireAction(await loadJob(prisma, id), actor, 'attach');
}

export async function addFiles(actor: AuthUser, id: number, files: Express.Multer.File[], meta: RequestMeta) {
  try {
    if (!files.length) throw badRequest('Choose at least one file');
    const prepared: { originalName: string; storedName: string; mimeType: string; sizeBytes: number; sha256: string; category: string }[] = [];
    for (const file of files) {
      const originalName = safeFileName(file.originalname);
      const type = FILE_TYPES[extensionOf(originalName)];
      const content = await fs.promises.readFile(file.path);
      if (!content.length) throw badRequest(`${originalName} is empty`);
      if (!type || !type.matches(content)) throw badRequest(`${originalName}: file content does not match its extension`);
      prepared.push({
        originalName, storedName: file.filename, mimeType: type.mime, sizeBytes: content.length,
        sha256: crypto.createHash('sha256').update(content).digest('hex'),
        category: policy.resultFileCategory(type.mime),
      });
    }
    await prisma.$transaction(async (db) => {
      const job = await lockJob(db, id);
      requireAction(job, actor, 'attach');
      if (job.attachments.length + prepared.length > policy.MAX_JOB_FILES) {
        throw badRequest(`A job can have at most ${policy.MAX_JOB_FILES} files`);
      }
      await db.resultAttachment.createMany({
        data: prepared.map((p) => ({ ...p, jobId: job.id, uploadedBy: BigInt(actor.id) })),
      });
      await touch(db, job.id);
      await addEvent(db, job.id, actor, 'FILES_ADDED', prepared.map((p) => p.originalName).join(', '));
      await auditJob(db, meta, actor, 'ATTACH', job.id, undefined,
        { files: prepared.map((p) => ({ name: p.originalName, size: p.sizeBytes, sha256: p.sha256 })) });
    });
  } catch (e) {
    await removeFiles(files);
    throw e;
  }
}

export async function getFile(id: number, fileId: number) {
  const job = await loadJob(prisma, id);
  const a = job.attachments.find((x) => Number(x.id) === fileId);
  if (!a) throw notFound('Attachment');
  const path = filePath(a.storedName);
  if (!fs.existsSync(path)) throw notFound('Stored file');
  return { path, name: a.originalName, mimeType: a.mimeType };
}

export async function removeFile(actor: AuthUser, id: number, fileId: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id);
    requireAction(job, actor, 'attach');
    const a = job.attachments.find((x) => Number(x.id) === fileId);
    if (!a) throw notFound('Attachment');
    await db.resultAttachment.update({ where: { id: a.id }, data: { deletedAt: new Date() } });
    await touch(db, job.id);
    await addEvent(db, job.id, actor, 'FILE_REMOVED', a.originalName);
    await auditJob(db, meta, actor, 'REMOVE_ATTACHMENT', job.id, { name: a.originalName, sha256: a.sha256 }, undefined);
  });
}
