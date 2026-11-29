/** Calibration records and certificates. Records are never deleted; wrong ones are voided. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { extensionOf, FILE_TYPES, safeFileName } from '../requests/file-rules';
import { filePath, removeFiles } from '../requests/upload';
import * as policy from './equipment.policy';
import { toCalibrationDto, toCalibrationRowDto } from './equipment.dto';
import { addEvent, findEquipment, lockEquipment, refreshSummary, toDbDate } from './equipment.repository';
import { calibrationListQuery, calibrationSchema } from './equipment.validation';

const person = { select: { fullName: true } } as const;
const include = { recorder: person, voider: person } as const;

const snapshot = async (db: Db, id: bigint) =>
  toCalibrationDto(await db.equipmentCalibration.findUniqueOrThrow({ where: { id }, include }));

async function findRecord(db: Db, equipmentId: number, recordId: number) {
  await findEquipment(db, equipmentId);
  const row = await db.equipmentCalibration.findFirst({ where: { id: BigInt(recordId), equipmentId: BigInt(equipmentId) } });
  if (!row) throw notFound('Calibration record');
  return row;
}

export async function listCalibrations(q: z.output<typeof calibrationListQuery>) {
  const and: Prisma.EquipmentCalibrationWhereInput[] = [{ equipment: { is: { deletedAt: null } } }];
  if (q.includeVoided !== 'true') and.push({ voidedAt: null });
  if (q.result) and.push({ result: q.result });
  if (q.equipmentId) and.push({ equipmentId: BigInt(q.equipmentId) });
  if (q.from) and.push({ calibrationDate: { gte: toDbDate(q.from)! } });
  if (q.to) and.push({ calibrationDate: { lte: toDbDate(q.to)! } });
  if (q.search) {
    const match = { contains: q.search, mode: 'insensitive' as const };
    and.push({ OR: [
      { certificateNumber: match }, { agency: match },
      { equipment: { is: { equipmentCode: match } } }, { equipment: { is: { name: match } } },
    ] });
  }
  const where: Prisma.EquipmentCalibrationWhereInput = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.equipmentCalibration.findMany({
      where, include: { ...include, equipment: true },
      orderBy: [{ calibrationDate: q.sortDir }, { id: 'desc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.equipmentCalibration.count({ where }),
  ]);
  return { data: rows.map(toCalibrationRowDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function addCalibration(
  actor: AuthUser, equipmentId: number, input: z.output<typeof calibrationSchema>, meta: RequestMeta,
) {
  return prisma.$transaction(async (db) => {
    const equipment = await lockEquipment(db, equipmentId);
    if (equipment.status === 'RETIRED') throw conflict('Retired equipment cannot be calibrated');
    let nextDueDate = input.nextDueDate;
    if (input.result !== 'FAIL' && !nextDueDate) {
      if (!equipment.calibrationIntervalMonths) throw badRequest('Enter the next due date');
      nextDueDate = policy.addMonths(input.calibrationDate, equipment.calibrationIntervalMonths);
    }
    const duplicate = await db.equipmentCalibration.findFirst({
      where: {
        equipmentId: equipment.id, voidedAt: null,
        certificateNumber: { equals: input.certificateNumber, mode: 'insensitive' },
      },
    });
    if (duplicate) throw conflict('This certificate number is already recorded for this equipment');
    const row = await db.equipmentCalibration.create({
      data: {
        equipmentId: equipment.id, calibrationDate: toDbDate(input.calibrationDate)!,
        nextDueDate: toDbDate(nextDueDate), result: input.result, calibrationType: input.calibrationType,
        agency: input.agency, certificateNumber: input.certificateNumber,
        referenceStandard: input.referenceStandard || null, remarks: input.remarks || null, recordedBy: BigInt(actor.id),
      },
    });
    await refreshSummary(db, equipment.id);
    await addEvent(db, equipment, actor, 'CALIBRATION_RECORDED',
      `${input.certificateNumber} · ${input.calibrationDate} · ${input.result}`);
    const dto = await snapshot(db, row.id);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'CREATE', entityType: 'calibration', entityId: dto.id,
      newValue: { equipmentCode: equipment.equipmentCode, ...dto },
    });
    return { id: dto.id };
  });
}

export async function voidCalibration(
  actor: AuthUser, equipmentId: number, recordId: number, reason: string, meta: RequestMeta,
) {
  await prisma.$transaction(async (db) => {
    const equipment = await lockEquipment(db, equipmentId);
    const row = await findRecord(db, equipmentId, recordId);
    if (row.voidedAt) throw conflict('This record is already void');
    const before = await snapshot(db, row.id);
    await db.equipmentCalibration.update({
      where: { id: row.id }, data: { voidedAt: new Date(), voidedBy: BigInt(actor.id), voidReason: reason },
    });
    // The previous valid record, if any, comes back into force.
    await refreshSummary(db, equipment.id);
    await addEvent(db, equipment, actor, 'CALIBRATION_VOIDED', `${row.certificateNumber}: ${reason}`);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'VOID', entityType: 'calibration', entityId: recordId,
      oldValue: before, newValue: { reason },
    });
  });
}

/** Checked before the upload is accepted, so invalid calls cannot write to disk. */
export async function assertCertificateAllowed(equipmentId: number, recordId: number) {
  const row = await findRecord(prisma, equipmentId, recordId);
  if (row.voidedAt) throw conflict('A void record cannot receive a certificate');
  if (row.certStoredName) throw conflict('A certificate is already attached. To replace it, void this record and enter it again.');
}

export async function attachCertificate(
  actor: AuthUser, equipmentId: number, recordId: number, files: Express.Multer.File[], meta: RequestMeta,
) {
  try {
    if (files.length !== 1) throw badRequest('Choose exactly one certificate file');
    const [file] = files;
    const name = safeFileName(file.originalname);
    const extension = extensionOf(name);
    if (!policy.CERTIFICATE_EXTENSIONS.includes(extension)) throw badRequest('A certificate must be a PDF, PNG or JPG file');
    const content = await fs.promises.readFile(file.path);
    const type = FILE_TYPES[extension];
    if (!content.length || !type.matches(content)) throw badRequest(`${name}: file content does not match its extension`);
    const sha256 = crypto.createHash('sha256').update(content).digest('hex');

    await prisma.$transaction(async (db) => {
      const equipment = await lockEquipment(db, equipmentId);
      const row = await findRecord(db, equipmentId, recordId);
      if (row.voidedAt || row.certStoredName) throw conflict('This record cannot receive a certificate');
      await db.equipmentCalibration.update({
        where: { id: row.id },
        data: {
          certOriginalName: name, certStoredName: file.filename, certMimeType: type.mime,
          certSizeBytes: content.length, certSha256: sha256,
        },
      });
      await addEvent(db, equipment, actor, 'CERTIFICATE_UPLOADED', `${row.certificateNumber}: ${name}`);
      await writeAudit(db, meta, {
        userId: actor.id, action: 'ATTACH', entityType: 'calibration', entityId: recordId,
        newValue: { name, size: content.length, sha256 },
      });
    });
  } catch (e) {
    await removeFiles(files);
    throw e;
  }
}

export async function getCertificate(equipmentId: number, recordId: number) {
  const row = await findRecord(prisma, equipmentId, recordId);
  if (!row.certStoredName) throw notFound('Certificate');
  const path = filePath(row.certStoredName);
  if (!fs.existsSync(path)) throw notFound('Stored file');
  return { path, name: row.certOriginalName!, mimeType: row.certMimeType! };
}
