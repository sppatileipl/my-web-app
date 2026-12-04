import crypto from 'node:crypto';
import fs from 'node:fs';
import { Prisma, TestRequest } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { requestEvent } from '../notifications/events';
import * as policy from './requests.policy';
import { detailInclude, listInclude, toDetailDto, toListDto } from './requests.dto';
import { actionSchema, createRequestSchema, requestListQuery, updateRequestSchema } from './requests.validation';
import { extensionOf, FILE_TYPES, MAX_FILES_PER_REQUEST, safeFileName } from './file-rules';
import { filePath, removeFiles } from './upload';

type Input = z.output<typeof createRequestSchema>;

const facts = (r: TestRequest): policy.RequestFacts => ({
  status: r.status, requesterId: Number(r.requesterId), departmentId: Number(r.departmentId),
});

const stale = () => conflict('This request was changed by someone else. Reload and try again.');

/** Database filter equivalent to policy.canView. */
function visibleWhere(actor: AuthUser): Prisma.TestRequestWhereInput {
  const v = policy.visibility(actor);
  if (v.everything) return {};
  const or: Prisma.TestRequestWhereInput[] = [];
  if (v.ownId !== null) or.push({ requesterId: BigInt(v.ownId) });
  if (v.allSubmitted) or.push({ status: { not: 'DRAFT' } });
  if (v.departmentId !== null) or.push({ departmentId: BigInt(v.departmentId), status: { not: 'DRAFT' } });
  return or.length ? { OR: or } : { id: BigInt(-1) };
}

export async function listRequests(actor: AuthUser, q: z.output<typeof requestListQuery>) {
  const and: Prisma.TestRequestWhereInput[] = [{ deletedAt: null }, visibleWhere(actor)];
  if (q.status) and.push({ status: q.status });
  if (q.priority) and.push({ priority: q.priority });
  if (q.departmentId) and.push({ departmentId: BigInt(q.departmentId) });
  // Date filters use India calendar days.
  if (q.from) and.push({ createdAt: { gte: new Date(`${q.from}T00:00:00+05:30`) } });
  if (q.to) and.push({ createdAt: { lte: new Date(`${q.to}T23:59:59.999+05:30`) } });
  if (q.view === 'mine') and.push({ requesterId: BigInt(actor.id) });
  if (q.view === 'to_approve') {
    and.push({ status: 'PENDING_APPROVAL', requesterId: { not: BigInt(actor.id) } });
    if (!actor.permissions.includes('requests.approve')) and.push({ id: BigInt(-1) });
    else if (actor.roleCode !== 'SUPER_ADMIN') and.push({ departmentId: BigInt(actor.departmentId ?? -1) });
  }
  if (q.view === 'overdue') {
    and.push({
      status: { in: ['PENDING_APPROVAL', 'SENT_BACK', 'SUBMITTED_TO_LAB', 'SAMPLE_RECEIVED'] },
      requiredDate: { lt: new Date(`${policy.todayInIndia()}T00:00:00Z`) },
    });
  }
  if (q.search) {
    const match: Prisma.StringFilter = { contains: q.search, mode: 'insensitive' };
    and.push({ OR: [
      { requestNumber: match }, { projectName: match }, { sampleDescription: match },
      { product: { name: match } }, { customer: { is: { name: match } } },
    ] });
  }
  const where: Prisma.TestRequestWhereInput = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.testRequest.findMany({
      where, include: listInclude, orderBy: [{ [q.sortBy]: q.sortDir }, { id: 'desc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.testRequest.count({ where }),
  ]);
  return { data: rows.map(toListDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

/** Records the actor may not see are reported as missing. */
export async function findVisible(db: Db, actor: AuthUser, id: number) {
  const row = await db.testRequest.findFirst({ where: { id: BigInt(id), deletedAt: null } });
  if (!row || !policy.canView(actor, facts(row))) throw notFound('Test request');
  return row;
}

/** Row lock, so edits, uploads and status changes cannot interleave. */
export async function lockRequest(db: Db, actor: AuthUser, id: number) {
  await db.$queryRaw`SELECT id FROM test_requests WHERE id = ${BigInt(id)} FOR UPDATE`;
  return findVisible(db, actor, id);
}

export async function getRequest(actor: AuthUser, id: number) {
  const row = await prisma.testRequest.findFirst({ where: { id: BigInt(id), deletedAt: null }, include: detailInclude });
  if (!row || !policy.canView(actor, facts(row))) throw notFound('Test request');
  const f = facts(row);
  return {
    ...toDetailDto(row),
    allowed: {
      actions: policy.allowedActions(actor, f),
      edit: policy.canEdit(actor, f),
      delete: policy.canDelete(actor, f),
      comment: actor.permissions.includes('requests.comment'),
    },
  };
}

export async function formOptions(actor: AuthUser) {
  const anyDept = actor.permissions.includes('requests.create_any_department');
  const live = { deletedAt: null, status: 'ACTIVE' };
  const [departments, customers] = await Promise.all([
    prisma.department.findMany({
      where: anyDept ? live : { ...live, id: BigInt(actor.departmentId ?? -1) }, orderBy: { name: 'asc' },
    }),
    prisma.customer.findMany({ where: live, orderBy: { name: 'asc' }, take: 2000 }),
  ]);
  return {
    departments: departments.map((d) => ({ id: Number(d.id), name: d.name, requiresHeadApproval: d.requiresHeadApproval })),
    customers: customers.map((c) => ({ id: Number(c.id), code: c.code, name: c.name })),
    defaultDepartmentId: actor.departmentId,
    today: policy.todayInIndia(),
  };
}

export const PRODUCT_MATCHES = 20;

/** Active products whose code, name or category contains the text. An exact code comes first. */
export async function productOptions(q: string) {
  const live = { deletedAt: null, status: 'ACTIVE' };
  const select = { id: true, code: true, name: true, category: true } as const;
  const like = { contains: q, mode: 'insensitive' as const };
  const [exact, rows] = await Promise.all([
    q ? prisma.product.findFirst({ where: { ...live, code: { equals: q, mode: 'insensitive' } }, select }) : null,
    prisma.product.findMany({
      where: q ? { ...live, OR: [{ code: like }, { name: like }, { category: like }] } : live,
      select, orderBy: { code: 'asc' }, take: PRODUCT_MATCHES + 1,
    }),
  ]);
  const list = exact ? [exact, ...rows.filter((r) => r.id !== exact.id)] : rows;
  return {
    items: list.slice(0, PRODUCT_MATCHES).map((p) => ({ ...p, id: Number(p.id) })),
    more: list.length > PRODUCT_MATCHES,
  };
}

function resolveDepartment(actor: AuthUser, requested: number | undefined, current?: number): number {
  const departmentId = requested ?? current ?? actor.departmentId;
  if (!departmentId) throw badRequest('Select a department');
  if (departmentId !== actor.departmentId && !actor.permissions.includes('requests.create_any_department')) {
    throw forbidden('You can only raise requests for your own department');
  }
  return departmentId;
}

async function assertReferences(db: Db, departmentId: number, productId: number, customerId: number | null) {
  const live = { deletedAt: null, status: 'ACTIVE' };
  if (!(await db.department.findFirst({ where: { id: BigInt(departmentId), ...live } }))) {
    throw badRequest('The department does not exist or is inactive');
  }
  if (!(await db.product.findFirst({ where: { id: BigInt(productId), ...live } }))) {
    throw badRequest('The product does not exist or is inactive');
  }
  if (customerId !== null && !(await db.customer.findFirst({ where: { id: BigInt(customerId), ...live } }))) {
    throw badRequest('The customer does not exist or is inactive');
  }
}

function assertNotPast(requiredDate: string) {
  if (requiredDate < policy.todayInIndia()) throw badRequest('Required date cannot be in the past');
}

const columns = (input: Input, departmentId: number) => ({
  departmentId: BigInt(departmentId),
  projectName: input.projectName,
  customerId: input.customerId === null ? null : BigInt(input.customerId),
  productId: BigInt(input.productId),
  sampleDescription: input.sampleDescription,
  sampleQuantity: input.sampleQuantity,
  testsRequired: input.testsRequired,
  priority: input.priority,
  requiredDate: new Date(`${input.requiredDate}T00:00:00Z`),
  remarks: input.remarks || null,
});

/** The upsert locks the year's row, so numbers are unique under concurrency. */
async function nextRequestNumber(db: Db) {
  const year = Number(policy.todayInIndia().slice(0, 4));
  const rows = await db.$queryRaw<{ last_number: number }[]>`
    INSERT INTO request_counters (year, last_number) VALUES (${year}::int, 1)
    ON CONFLICT (year) DO UPDATE SET last_number = request_counters.last_number + 1
    RETURNING last_number`;
  return policy.formatRequestNumber(year, rows[0].last_number);
}

const snapshot = async (db: Db, id: bigint) =>
  toListDto(await db.testRequest.findUniqueOrThrow({ where: { id }, include: listInclude }));

export async function createRequest(actor: AuthUser, input: Input, meta: RequestMeta) {
  const departmentId = resolveDepartment(actor, input.departmentId);
  assertNotPast(input.requiredDate);
  return prisma.$transaction(async (db) => {
    await assertReferences(db, departmentId, input.productId, input.customerId);
    const row = await db.testRequest.create({
      data: { ...columns(input, departmentId), requestNumber: await nextRequestNumber(db), requesterId: BigInt(actor.id) },
    });
    await db.requestStatusHistory.create({ data: { requestId: row.id, toStatus: 'DRAFT', changedBy: BigInt(actor.id) } });
    const dto = await snapshot(db, row.id);
    await writeAudit(db, meta, { userId: actor.id, action: 'CREATE', entityType: 'test_request', entityId: dto.id, newValue: dto });
    return dto;
  });
}

export async function updateRequest(actor: AuthUser, id: number, input: z.output<typeof updateRequestSchema>, meta: RequestMeta) {
  assertNotPast(input.requiredDate);
  return prisma.$transaction(async (db) => {
    const row = await lockRequest(db, actor, id);
    if (!policy.canEdit(actor, facts(row))) throw forbidden('This request can no longer be edited by you');
    if (row.version !== input.version) throw stale();
    const departmentId = resolveDepartment(actor, input.departmentId, Number(row.departmentId));
    await assertReferences(db, departmentId, input.productId, input.customerId);
    const before = await snapshot(db, row.id);
    await db.testRequest.update({
      where: { id: row.id }, data: { ...columns(input, departmentId), version: { increment: 1 } },
    });
    const dto = await snapshot(db, row.id);
    await writeAudit(db, meta, { userId: actor.id, action: 'UPDATE', entityType: 'test_request', entityId: id, oldValue: before, newValue: dto });
    return dto;
  });
}

/** Someone other than the requester must be able to approve, or the request would be stuck. */
async function assertApproverExists(db: Db, departmentId: bigint, requesterId: bigint) {
  const count = await db.user.count({
    where: {
      departmentId, id: { not: requesterId }, status: 'ACTIVE', deletedAt: null,
      role: { permissions: { some: { permission: { code: 'requests.approve' } } } },
    },
  });
  if (!count) {
    throw conflict('No other active user in this department can approve requests. Ask the administrator to add a Department Head.');
  }
}

export async function performAction(actor: AuthUser, id: number, input: z.output<typeof actionSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockRequest(db, actor, id);
    if (row.version !== input.version) throw stale();
    if (!policy.allowedActions(actor, facts(row)).includes(input.action)) {
      throw forbidden('This action is not allowed for you in the current status');
    }
    const department = await db.department.findUniqueOrThrow({ where: { id: row.departmentId } });
    if (input.action === 'submit') {
      assertNotPast(row.requiredDate.toISOString().slice(0, 10));
      await assertReferences(db, Number(row.departmentId), Number(row.productId),
        row.customerId === null ? null : Number(row.customerId));
      if (department.requiresHeadApproval) await assertApproverExists(db, row.departmentId, row.requesterId);
    }
    const to = policy.nextStatus(input.action, department.requiresHeadApproval);
    const remarks = input.remarks || null;
    await db.testRequest.update({
      where: { id: row.id },
      data: { status: to, version: { increment: 1 }, submittedAt: input.action === 'submit' ? new Date() : undefined },
    });
    await db.requestStatusHistory.create({
      data: { requestId: row.id, fromStatus: row.status, toStatus: to, changedBy: BigInt(actor.id), remarks },
    });
    const decision = { approve: 'APPROVED', reject: 'REJECTED', send_back: 'SENT_BACK' } as const;
    if (input.action === 'approve' || input.action === 'reject' || input.action === 'send_back') {
      await db.approval.create({
        data: { requestId: row.id, stage: 'DEPT_HEAD', decision: decision[input.action], decidedBy: BigInt(actor.id), remarks },
      });
    }
    await requestEvent(db, actor.id, row, input.action, to);
    await writeAudit(db, meta, {
      userId: actor.id, action: input.action.toUpperCase(), entityType: 'test_request', entityId: id,
      oldValue: { status: row.status }, newValue: { status: to, remarks },
    });
  });
  // Cancelled and rejected requests may drop out of the actor's scope, so return only the id.
  return { id };
}

export async function deleteRequest(actor: AuthUser, id: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockRequest(db, actor, id);
    if (!policy.canDelete(actor, facts(row))) throw forbidden('Only a draft can be deleted by its author');
    const before = await snapshot(db, row.id);
    await db.testRequest.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
    await writeAudit(db, meta, { userId: actor.id, action: 'DELETE', entityType: 'test_request', entityId: id, oldValue: before });
  });
}

export async function addComment(actor: AuthUser, id: number, body: string, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await findVisible(db, actor, id);
    await db.comment.create({ data: { requestId: row.id, userId: BigInt(actor.id), body } });
    await writeAudit(db, meta, { userId: actor.id, action: 'COMMENT', entityType: 'test_request', entityId: id, newValue: { body } });
  });
}

/** Run before the upload is accepted, so unauthorised callers cannot write to disk. */
export async function assertCanAttach(actor: AuthUser, id: number) {
  const row = await findVisible(prisma, actor, id);
  if (!policy.canEdit(actor, facts(row))) throw forbidden('Attachments can be changed only by the author of a draft or sent-back request');
}

export async function addAttachments(actor: AuthUser, id: number, files: Express.Multer.File[], meta: RequestMeta) {
  try {
    if (!files.length) throw badRequest('Choose at least one file');
    const prepared: { originalName: string; storedName: string; mimeType: string; sizeBytes: number; sha256: string }[] = [];
    for (const file of files) {
      const originalName = safeFileName(file.originalname);
      const type = FILE_TYPES[extensionOf(originalName)];
      const content = await fs.promises.readFile(file.path);
      if (!content.length) throw badRequest(`${originalName} is empty`);
      if (!type || !type.matches(content)) throw badRequest(`${originalName}: file content does not match its extension`);
      prepared.push({
        originalName, storedName: file.filename, mimeType: type.mime, sizeBytes: content.length,
        sha256: crypto.createHash('sha256').update(content).digest('hex'),
      });
    }
    await prisma.$transaction(async (db) => {
      const row = await lockRequest(db, actor, id);
      if (!policy.canEdit(actor, facts(row))) throw forbidden('Attachments can no longer be changed');
      const existing = await db.requestAttachment.count({ where: { requestId: row.id, deletedAt: null } });
      if (existing + prepared.length > MAX_FILES_PER_REQUEST) {
        throw badRequest(`A request can have at most ${MAX_FILES_PER_REQUEST} attachments`);
      }
      await db.requestAttachment.createMany({
        data: prepared.map((p) => ({ ...p, requestId: row.id, uploadedBy: BigInt(actor.id) })),
      });
      await db.testRequest.update({ where: { id: row.id }, data: { version: { increment: 1 } } });
      await writeAudit(db, meta, {
        userId: actor.id, action: 'ATTACH', entityType: 'test_request', entityId: id,
        newValue: { files: prepared.map((p) => ({ name: p.originalName, size: p.sizeBytes, sha256: p.sha256 })) },
      });
    });
  } catch (e) {
    await removeFiles(files);
    throw e;
  }
}

async function liveAttachment(db: Db, requestId: bigint, attachmentId: number) {
  const a = await db.requestAttachment.findFirst({ where: { id: BigInt(attachmentId), requestId, deletedAt: null } });
  if (!a) throw notFound('Attachment');
  return a;
}

export async function getAttachment(actor: AuthUser, id: number, attachmentId: number) {
  const row = await findVisible(prisma, actor, id);
  const a = await liveAttachment(prisma, row.id, attachmentId);
  const path = filePath(a.storedName);
  if (!fs.existsSync(path)) throw notFound('Stored file');
  return { path, name: a.originalName, mimeType: a.mimeType };
}

export async function removeAttachment(actor: AuthUser, id: number, attachmentId: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockRequest(db, actor, id);
    if (!policy.canEdit(actor, facts(row))) throw forbidden('Attachments can no longer be changed');
    const a = await liveAttachment(db, row.id, attachmentId);
    // Soft delete: the file stays on disk for the audit record.
    await db.requestAttachment.update({ where: { id: a.id }, data: { deletedAt: new Date() } });
    await db.testRequest.update({ where: { id: row.id }, data: { version: { increment: 1 } } });
    await writeAudit(db, meta, {
      userId: actor.id, action: 'REMOVE_ATTACHMENT', entityType: 'test_request', entityId: id,
      oldValue: { name: a.originalName, sha256: a.sha256 },
    });
  });
}
