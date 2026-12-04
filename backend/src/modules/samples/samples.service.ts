import crypto from 'node:crypto';
import fs from 'node:fs';
import { Prisma, Sample } from '@prisma/client';
import QRCode from 'qrcode';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { canView, canViewAny, todayInIndia, visibility } from '../requests/requests.policy';
import { findVisible, lockRequest } from '../requests/requests.service';
import { extensionOf, FILE_TYPES, safeFileName } from '../requests/file-rules';
import { filePath, removeFiles } from '../requests/upload';
import * as policy from './samples.policy';
import { sampleDetailInclude, sampleListInclude, toSampleDetailDto, toSampleDto } from './samples.dto';
import { createSampleSchema, sampleActionSchema, sampleListQuery, updateSampleSchema } from './samples.validation';

export const MAX_ATTACHMENTS_PER_SAMPLE = 20;

const stale = () => conflict('This sample was changed by someone else. Reload and try again.');

/** A sample is visible exactly when its test request is visible. */
export function visibleRequestWhere(actor: AuthUser): Prisma.TestRequestWhereInput {
  if (!canViewAny(actor)) return { id: BigInt(-1) };
  const v = visibility(actor);
  if (v.everything) return {};
  const or: Prisma.TestRequestWhereInput[] = [];
  if (v.ownId !== null) or.push({ requesterId: BigInt(v.ownId) });
  if (v.allSubmitted) or.push({ status: { not: 'DRAFT' } });
  if (v.departmentId !== null) or.push({ departmentId: BigInt(v.departmentId), status: { not: 'DRAFT' } });
  return or.length ? { OR: or } : { id: BigInt(-1) };
}

async function findVisibleSample(db: Db, actor: AuthUser, id: number) {
  const row = await db.sample.findFirst({ where: { id: BigInt(id), deletedAt: null }, include: { request: true } });
  if (!row || !canView(actor, {
    status: row.request.status, requesterId: Number(row.request.requesterId), departmentId: Number(row.request.departmentId),
  })) throw notFound('Sample');
  return row;
}

/**
 * All sample changes lock the parent request first. This gives one lock order,
 * and also blocks a request cancellation from racing a sample receipt.
 */
async function lockSample(db: Db, actor: AuthUser, id: number) {
  const first = await findVisibleSample(db, actor, id);
  await lockRequest(db, actor, Number(first.requestId));
  return findVisibleSample(db, actor, id);
}

const snapshot = async (db: Db, id: bigint) =>
  toSampleDto(await db.sample.findUniqueOrThrow({ where: { id }, include: sampleListInclude }));

interface EventData { location?: string | null; handedTo?: string | null; method?: string | null; referenceNo?: string | null; remarks?: string | null }

const addEvent = (db: Db, sample: Sample, actor: AuthUser, eventType: string, toStatus: string, data: EventData = {}, from?: string) =>
  db.sampleEvent.create({
    data: { sampleId: sample.id, eventType, fromStatus: from, toStatus, performedBy: BigInt(actor.id), ...data },
  });

/** Keeps the request status in step with whether the lab has accepted any sample. */
async function syncRequestStatus(db: Db, actor: AuthUser, requestId: bigint, meta: RequestMeta) {
  const request = await db.testRequest.findUniqueOrThrow({ where: { id: requestId } });
  if (!policy.RECEIVABLE_REQUEST_STATUSES.includes(request.status)) return;
  const accepted = await db.sample.count({
    where: {
      requestId, deletedAt: null,
      OR: [
        { status: { in: [...policy.COUNTS_AS_RECEIVED] } },
        // Returned or disposed samples still count unless they were rejected at receipt.
        { status: { in: ['RETURNED', 'DISPOSED'] }, events: { none: { eventType: 'REJECTED' } } },
      ],
    },
  });
  const status = accepted > 0 ? 'SAMPLE_RECEIVED' : 'SUBMITTED_TO_LAB';
  if (status === request.status) return;
  await db.testRequest.update({ where: { id: requestId }, data: { status, version: { increment: 1 } } });
  await db.requestStatusHistory.create({
    data: { requestId, fromStatus: request.status, toStatus: status, changedBy: BigInt(actor.id) },
  });
  await writeAudit(db, meta, {
    userId: actor.id, action: 'STATUS_CHANGE', entityType: 'test_request', entityId: Number(requestId),
    oldValue: { status: request.status }, newValue: { status },
  });
}

export async function listSamples(actor: AuthUser, q: z.output<typeof sampleListQuery>) {
  const and: Prisma.SampleWhereInput[] = [{ deletedAt: null }, { request: { is: { deletedAt: null, AND: [visibleRequestWhere(actor)] } } }];
  if (q.status) and.push({ status: q.status });
  if (q.condition) and.push({ condition: q.condition });
  if (q.requestId) and.push({ requestId: BigInt(q.requestId) });
  if (q.departmentId) and.push({ request: { is: { departmentId: BigInt(q.departmentId) } } });
  if (q.retestOnly === 'true') and.push({ retestOfId: { not: null } });
  if (q.from) and.push({ receivedAt: { gte: new Date(`${q.from}T00:00:00+05:30`) } });
  if (q.to) and.push({ receivedAt: { lte: new Date(`${q.to}T23:59:59.999+05:30`) } });
  if (q.search) {
    const match: Prisma.StringFilter = { contains: q.search, mode: 'insensitive' };
    and.push({ OR: [
      { sampleCode: match }, { description: match },
      { batchNumber: { contains: q.search, mode: 'insensitive' } },
      { serialNumbers: { contains: q.search, mode: 'insensitive' } },
      { storageLocation: { contains: q.search, mode: 'insensitive' } },
      { request: { is: { requestNumber: match } } }, { request: { is: { projectName: match } } },
    ] });
  }
  const where: Prisma.SampleWhereInput = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.sample.findMany({
      where, include: sampleListInclude, orderBy: [{ [q.sortBy]: q.sortDir }, { id: 'desc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.sample.count({ where }),
  ]);
  return { data: rows.map(toSampleDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function receivableRequests(actor: AuthUser) {
  const rows = await prisma.testRequest.findMany({
    where: { deletedAt: null, status: { in: policy.RECEIVABLE_REQUEST_STATUSES }, AND: [visibleRequestWhere(actor)] },
    include: {
      department: { select: { name: true } }, product: { select: { name: true } },
      requester: { select: { fullName: true } },
      samples: { where: { deletedAt: null, status: { not: 'REJECTED' } }, select: { quantity: true } },
    },
    orderBy: { id: 'desc' }, take: 500,
  });
  return rows.map((r) => ({
    id: Number(r.id), requestNumber: r.requestNumber, projectName: r.projectName, department: r.department.name,
    product: r.product.name, requester: r.requester.fullName, sampleDescription: r.sampleDescription,
    requestedQuantity: r.sampleQuantity, receivedQuantity: r.samples.reduce((sum, s) => sum + s.quantity, 0),
  }));
}

export async function getSample(actor: AuthUser, id: number) {
  const row = await prisma.sample.findFirst({ where: { id: BigInt(id), deletedAt: null }, include: sampleDetailInclude });
  if (!row || !canView(actor, {
    status: row.request.status, requesterId: Number(row.request.requesterId), departmentId: Number(row.request.departmentId),
  })) throw notFound('Sample');
  const manage = actor.permissions.includes('samples.manage');
  return {
    ...toSampleDetailDto(row),
    allowed: {
      actions: manage ? policy.sampleActions(row.status) : [],
      edit: manage && !policy.isClosed(row.status),
      // Documents such as a signed return note may be added after closure.
      attach: manage,
      removeAttachment: manage && !policy.isClosed(row.status),
      delete: actor.permissions.includes('samples.delete') && policy.canDeleteSample(row.status) && row.retests.length === 0,
    },
  };
}

export async function findByCode(actor: AuthUser, code: string) {
  const row = await prisma.sample.findFirst({ where: { sampleCode: code, deletedAt: null }, select: { id: true } });
  if (!row) throw notFound('Sample');
  await findVisibleSample(prisma, actor, Number(row.id));
  return { id: Number(row.id) };
}

/** The QR holds only a link with the sample code; signing in is still required to see data. */
export async function sampleQr(actor: AuthUser, id: number) {
  const row = await findVisibleSample(prisma, actor, id);
  const text = `${env.APP_URL.replace(/\/$/, '')}/samples/code/${row.sampleCode}`;
  const dataUrl = await QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 2, width: 320 });
  return { text, dataUrl };
}

async function nextSampleCode(db: Db) {
  const year = Number(todayInIndia().slice(0, 4));
  const rows = await db.$queryRaw<{ last_number: number }[]>`
    INSERT INTO sample_counters (year, last_number) VALUES (${year}::int, 1)
    ON CONFLICT (year) DO UPDATE SET last_number = sample_counters.last_number + 1
    RETURNING last_number`;
  return policy.formatSampleCode(year, rows[0].last_number);
}

const detailColumns = (input: z.output<typeof updateSampleSchema> | z.output<typeof createSampleSchema>) => ({
  description: input.description, quantity: input.quantity, unit: input.unit,
  batchNumber: input.batchNumber || null, serialNumbers: input.serialNumbers || null,
  condition: input.condition, conditionNotes: input.conditionNotes || null,
  receivedAt: new Date(input.receivedAt), receivedFrom: input.receivedFrom,
});

export async function registerSample(actor: AuthUser, input: z.output<typeof createSampleSchema>, meta: RequestMeta) {
  return prisma.$transaction(async (db) => {
    const request = await lockRequest(db, actor, input.requestId);
    if (!policy.RECEIVABLE_REQUEST_STATUSES.includes(request.status)) {
      throw conflict('Samples can be registered only after the request reaches the lab');
    }
    let retestOfId: bigint | null = null;
    if (input.retestOfCode) {
      const parent = await db.sample.findFirst({ where: { sampleCode: input.retestOfCode, deletedAt: null } });
      if (!parent) throw badRequest('The original sample code was not found');
      const parentRequest = await findVisible(db, actor, Number(parent.requestId));
      if (parentRequest.productId !== request.productId) throw badRequest('The original sample belongs to a different product');
      retestOfId = parent.id;
    }
    const location = input.storageLocation || null;
    // A location given at receipt means the sample goes straight to storage.
    const status = location ? 'IN_STORAGE' : 'RECEIVED';
    const row = await db.sample.create({
      data: {
        ...detailColumns(input), sampleCode: await nextSampleCode(db), requestId: request.id,
        receivedBy: BigInt(actor.id), storageLocation: location, status,
        retestOfId, retestReason: retestOfId ? input.retestReason : null,
      },
    });
    await addEvent(db, row, actor, 'REGISTERED', status, {
      location, remarks: retestOfId ? `Retest of ${input.retestOfCode}: ${input.retestReason}` : null,
    });
    const dto = await snapshot(db, row.id);
    await writeAudit(db, meta, { userId: actor.id, action: 'CREATE', entityType: 'sample', entityId: dto.id, newValue: dto });
    await syncRequestStatus(db, actor, request.id, meta);
    return { id: dto.id, sampleCode: dto.sampleCode };
  });
}

export async function updateSample(actor: AuthUser, id: number, input: z.output<typeof updateSampleSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockSample(db, actor, id);
    if (policy.isClosed(row.status)) throw conflict('A returned or disposed sample cannot be edited');
    if (row.version !== input.version) throw stale();
    const before = await snapshot(db, row.id);
    const updated = await db.sample.update({
      where: { id: row.id }, data: { ...detailColumns(input), version: { increment: 1 } },
    });
    await addEvent(db, updated, actor, 'UPDATED', updated.status, { remarks: 'Sample details corrected' }, row.status);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'UPDATE', entityType: 'sample', entityId: id,
      oldValue: before, newValue: await snapshot(db, row.id),
    });
  });
  return { id };
}

export async function sampleAction(actor: AuthUser, id: number, input: z.output<typeof sampleActionSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockSample(db, actor, id);
    if (row.version !== input.version) throw stale();
    if (!policy.sampleActions(row.status).includes(input.action)) {
      throw conflict('This action is not allowed in the current sample status');
    }
    if (['reject', 'return', 'dispose'].includes(input.action)
      && await db.testJob.count({ where: { sampleId: row.id, deletedAt: null, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } })) {
      throw conflict('Submit or cancel the open test jobs of this sample first');
    }
    const movesStock = input.action === 'store' || input.action === 'move';
    const status = policy.nextSampleStatus(input.action, !!row.storageLocation);
    const closing = policy.isClosed(status);
    // A closed or rejected sample is no longer in a storage slot.
    const storageLocation = movesStock ? input.location! : closing || status === 'REJECTED' ? null : row.storageLocation;
    const updated = await db.sample.update({
      where: { id: row.id }, data: { status, storageLocation, version: { increment: 1 } },
    });
    await addEvent(db, updated, actor, policy.EVENT_TYPE[input.action], status, {
      location: movesStock ? input.location : null,
      handedTo: input.action === 'return' ? input.handedTo : null,
      method: input.action === 'dispose' ? input.method : null,
      referenceNo: input.referenceNo || null,
      remarks: input.remarks || null,
    }, row.status);
    await writeAudit(db, meta, {
      userId: actor.id, action: policy.EVENT_TYPE[input.action], entityType: 'sample', entityId: id,
      oldValue: { status: row.status, storageLocation: row.storageLocation },
      newValue: { status, storageLocation, handedTo: input.handedTo, method: input.method, referenceNo: input.referenceNo, remarks: input.remarks },
    });
    await syncRequestStatus(db, actor, row.requestId, meta);
  });
  return { id };
}

export async function deleteSample(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockSample(db, actor, id);
    if (row.version !== version) throw stale();
    if (!policy.canDeleteSample(row.status)) throw conflict('A sample in this status cannot be deleted');
    if (await db.sample.count({ where: { retestOfId: row.id, deletedAt: null } })) {
      throw conflict('This sample has retest records and cannot be deleted');
    }
    if (await db.testJob.count({ where: { sampleId: row.id, deletedAt: null } })) {
      throw conflict('This sample has test jobs and cannot be deleted');
    }
    if (await db.report.count({ where: { sampleId: row.id, deletedAt: null } })) {
      throw conflict('This sample has test reports and cannot be deleted');
    }
    const before = await snapshot(db, row.id);
    const updated = await db.sample.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
    await addEvent(db, updated, actor, 'DELETED', row.status, { remarks: reason }, row.status);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'DELETE', entityType: 'sample', entityId: id, oldValue: before, newValue: { reason },
    });
    await syncRequestStatus(db, actor, row.requestId, meta);
  });
}

/** Checked before the upload is accepted, so unauthorised callers cannot write to disk. */
export async function assertSampleVisible(actor: AuthUser, id: number) {
  await findVisibleSample(prisma, actor, id);
}

export async function addSampleAttachments(actor: AuthUser, id: number, files: Express.Multer.File[], meta: RequestMeta) {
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
        category: type.mime.startsWith('image/') ? 'PHOTO' : 'DOCUMENT',
      });
    }
    await prisma.$transaction(async (db) => {
      const row = await lockSample(db, actor, id);
      const existing = await db.sampleAttachment.count({ where: { sampleId: row.id, deletedAt: null } });
      if (existing + prepared.length > MAX_ATTACHMENTS_PER_SAMPLE) {
        throw badRequest(`A sample can have at most ${MAX_ATTACHMENTS_PER_SAMPLE} files`);
      }
      await db.sampleAttachment.createMany({
        data: prepared.map((p) => ({ ...p, sampleId: row.id, uploadedBy: BigInt(actor.id) })),
      });
      await writeAudit(db, meta, {
        userId: actor.id, action: 'ATTACH', entityType: 'sample', entityId: id,
        newValue: { files: prepared.map((p) => ({ name: p.originalName, size: p.sizeBytes, sha256: p.sha256 })) },
      });
    });
  } catch (e) {
    await removeFiles(files);
    throw e;
  }
}

async function liveAttachment(db: Db, sampleId: bigint, attachmentId: number) {
  const a = await db.sampleAttachment.findFirst({ where: { id: BigInt(attachmentId), sampleId, deletedAt: null } });
  if (!a) throw notFound('Attachment');
  return a;
}

export async function getSampleAttachment(actor: AuthUser, id: number, attachmentId: number) {
  const row = await findVisibleSample(prisma, actor, id);
  const a = await liveAttachment(prisma, row.id, attachmentId);
  const path = filePath(a.storedName);
  if (!fs.existsSync(path)) throw notFound('Stored file');
  return { path, name: a.originalName, mimeType: a.mimeType };
}

export async function removeSampleAttachment(actor: AuthUser, id: number, attachmentId: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockSample(db, actor, id);
    if (!actor.permissions.includes('samples.manage')) throw forbidden();
    if (policy.isClosed(row.status)) throw conflict('Files of a returned or disposed sample cannot be removed');
    const a = await liveAttachment(db, row.id, attachmentId);
    await db.sampleAttachment.update({ where: { id: a.id }, data: { deletedAt: new Date() } });
    await writeAudit(db, meta, {
      userId: actor.id, action: 'REMOVE_ATTACHMENT', entityType: 'sample', entityId: id,
      oldValue: { name: a.originalName, sha256: a.sha256 },
    });
  });
}
