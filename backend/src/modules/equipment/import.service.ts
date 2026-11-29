/** Bulk creation of equipment with its last calibration. All rows are saved, or none. */
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { safeFileName } from '../requests/file-rules';
import { todayInIndia } from '../requests/requests.policy';
import { calibrationState } from './equipment.policy';
import { toCalibrationDto } from './equipment.dto';
import { addEvent, refreshSummary, toDbDate } from './equipment.repository';
import { snapshot } from './equipment.service';
import { ImportFileError, ImportRow, readImport } from './import.rules';

export interface UploadedCsv { originalname: string; buffer: Buffer }

/** Reads the file and adds database checks. Nothing is written. */
async function check(db: Db, file: UploadedCsv) {
  let rows: ImportRow[];
  try {
    rows = readImport(file.buffer);
  } catch (e) {
    if (e instanceof ImportFileError) throw badRequest(e.message);
    throw e;
  }
  // Deleted equipment keeps its ID, so it counts as existing.
  const existing = new Set(
    (await db.equipment.findMany({
      where: { equipmentCode: { in: rows.map((r) => r.equipmentId).filter(Boolean) } },
      select: { equipmentCode: true },
    })).map((e) => e.equipmentCode),
  );
  for (const row of rows) {
    if (!existing.has(row.equipmentId)) continue;
    row.errors.push({ column: 'equipment_id', message: 'This ID already exists. Import never changes existing equipment.' });
    row.equipment = null;
    row.calibration = null;
  }
  return { rows, sha256: crypto.createHash('sha256').update(file.buffer).digest('hex') };
}

export async function previewImport(file: UploadedCsv) {
  const { rows, sha256 } = await check(prisma, file);
  const today = todayInIndia();
  const invalid = rows.filter((r) => r.errors.length).length;
  return {
    sha256,
    totals: {
      rows: rows.length, valid: rows.length - invalid, invalid,
      calibrations: rows.filter((r) => r.calibration).length,
    },
    rows: rows.map((r) => ({
      rowNumber: r.rowNumber, equipmentId: r.equipmentId, name: r.name, errors: r.errors,
      calibration: r.calibration && {
        calibrationDate: r.calibration.calibrationDate, nextDueDate: r.calibration.nextDueDate,
        result: r.calibration.result, certificateNumber: r.calibration.certificateNumber,
      },
      // The state the machine will have after import.
      calibrationState: r.equipment && calibrationState({
        calibrationRequired: r.equipment.calibrationRequired,
        calibrationResult: r.calibration?.result ?? null,
        calibrationDueDate: r.calibration?.nextDueDate ?? null,
        recalibrationPending: false,
      }, today),
    })),
  };
}

async function createOne(db: Db, actor: AuthUser, row: ImportRow, source: string, meta: RequestMeta) {
  const e = row.equipment!;
  const created = await db.equipment.create({
    data: {
      equipmentCode: e.equipmentCode, name: e.name, category: e.category || null, make: e.make, model: e.model,
      serialNumber: e.serialNumber, location: e.location, rangeAccuracy: e.rangeAccuracy || null,
      commissionedOn: toDbDate(e.commissionedOn), remarks: e.remarks || null,
      calibrationRequired: e.calibrationRequired, calibrationIntervalMonths: e.calibrationIntervalMonths,
      maintenanceIntervalMonths: e.maintenanceIntervalMonths,
    },
  });
  await addEvent(db, created, actor, 'CREATED', source);

  const c = row.calibration;
  if (c) {
    const person = { select: { fullName: true } } as const;
    const record = await db.equipmentCalibration.create({
      data: {
        equipmentId: created.id, calibrationDate: toDbDate(c.calibrationDate)!, nextDueDate: toDbDate(c.nextDueDate),
        result: c.result, calibrationType: c.calibrationType, agency: c.agency,
        certificateNumber: c.certificateNumber, referenceStandard: c.referenceStandard || null,
        remarks: c.remarks || null, recordedBy: BigInt(actor.id),
      },
      include: { recorder: person, voider: person },
    });
    await refreshSummary(db, created.id);
    await addEvent(db, created, actor, 'CALIBRATION_RECORDED',
      `${c.certificateNumber} · ${c.calibrationDate} · ${c.result} (${source})`);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'CREATE', entityType: 'calibration', entityId: Number(record.id),
      newValue: { equipmentCode: e.equipmentCode, source, ...toCalibrationDto(record) },
    });
  }
  await writeAudit(db, meta, {
    userId: actor.id, action: 'CREATE', entityType: 'equipment', entityId: Number(created.id),
    newValue: { source, ...(await snapshot(db, created.id)) },
  });
}

/** `expectedSha256` is the value from the preview, so only the reviewed file can be saved. */
export async function commitImport(actor: AuthUser, file: UploadedCsv, expectedSha256: string, meta: RequestMeta) {
  const fileName = safeFileName(file.originalname);
  try {
    return await prisma.$transaction(async (db) => {
      const { rows, sha256 } = await check(db, file);
      if (sha256 !== expectedSha256) throw conflict('The file is not the one that was previewed. Preview it again.');
      const invalid = rows.filter((r) => r.errors.length);
      if (invalid.length) {
        throw badRequest(`${invalid.length} row(s) have errors, so nothing was imported. Preview the file again.`);
      }
      const source = `Imported from CSV: ${fileName}`;
      for (const row of rows) await createOne(db, actor, row, source, meta);
      const totals = { equipment: rows.length, calibrations: rows.filter((r) => r.calibration).length };
      await writeAudit(db, meta, {
        userId: actor.id, action: 'IMPORT', entityType: 'equipment', entityId: null,
        newValue: { fileName, sha256, ...totals },
      });
      return totals;
    }, { maxWait: 10_000, timeout: 120_000 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw conflict('An equipment ID was added by someone else. Nothing was imported. Preview the file again.');
    }
    throw e;
  }
}
