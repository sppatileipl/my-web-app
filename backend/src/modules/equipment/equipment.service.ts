/** Equipment master: listing, detail, create, edit, status, delete, QR and availability. */
import { Prisma } from '@prisma/client';
import QRCode from 'qrcode';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma, Db } from '../../lib/prisma';
import { conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { todayInIndia } from '../requests/requests.policy';
import * as policy from './equipment.policy';
import {
  toCalibrationDto, toEquipmentDto, toEventDto, toMaintenanceDto,
} from './equipment.dto';
import { addEvent, findEquipment, lockEquipment, toDbDate } from './equipment.repository';
import {
  createEquipmentSchema, equipmentListQuery, statusChangeSchema, updateEquipmentSchema,
} from './equipment.validation';

const stale = () => conflict('This equipment was changed by someone else. Reload and try again.');
const duplicateCode = () => conflict('This equipment ID is already in use (deleted records keep their ID)');

export const snapshot = async (db: Db, id: bigint) =>
  toEquipmentDto(await db.equipment.findUniqueOrThrow({ where: { id } }), todayInIndia());

/** SQL form of policy.calibrationState, so that filtering and paging happen in the database. */
export function calibrationStateWhere(state: policy.CalibrationState, today: string): Prisma.EquipmentWhereInput {
  const soon = toDbDate(policy.addDays(today, policy.DUE_SOON_DAYS))!;
  const now = toDbDate(today)!;
  const required = { calibrationRequired: true };
  const inForce = { ...required, calibrationResult: { in: ['PASS', 'LIMITED'] }, recalibrationPending: false };
  switch (state) {
    case 'NOT_REQUIRED': return { calibrationRequired: false };
    case 'NOT_CALIBRATED': return { ...required, calibrationResult: null };
    case 'FAILED': return { ...required, calibrationResult: 'FAIL' };
    case 'RECALIBRATION_REQUIRED':
      return { ...required, calibrationResult: { in: ['PASS', 'LIMITED'] }, recalibrationPending: true };
    case 'OVERDUE': return { ...inForce, calibrationDueDate: { lt: now } };
    case 'DUE_SOON': return { ...inForce, calibrationDueDate: { gte: now, lte: soon } };
    case 'VALID': return { ...inForce, calibrationDueDate: { gt: soon } };
  }
}

export async function listEquipment(q: z.output<typeof equipmentListQuery>) {
  const today = todayInIndia();
  const and: Prisma.EquipmentWhereInput[] = [{ deletedAt: null }];
  if (q.status) and.push({ status: q.status });
  if (q.calibrationState) and.push(calibrationStateWhere(q.calibrationState, today));
  if (q.search) {
    const match = { contains: q.search, mode: 'insensitive' as const };
    and.push({ OR: [
      { equipmentCode: match }, { name: match }, { make: match }, { model: match },
      { serialNumber: match }, { location: match }, { category: match },
    ] });
  }
  const where: Prisma.EquipmentWhereInput = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.equipment.findMany({
      where, orderBy: [{ [q.sortBy]: q.sortDir }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.equipment.count({ where }),
  ]);
  return { data: rows.map((r) => toEquipmentDto(r, today)), meta: { page: q.page, pageSize: q.pageSize, total } };
}

/** Calibration and maintenance items that need attention. Retired equipment is ignored. */
export async function alerts() {
  const today = todayInIndia();
  const rows = await prisma.equipment.findMany({
    where: { deletedAt: null, status: { not: 'RETIRED' } }, orderBy: { equipmentCode: 'asc' },
  });
  const all = rows.map((r) => toEquipmentDto(r, today));
  const soon = policy.addDays(today, policy.DUE_SOON_DAYS);
  const brief = (e: (typeof all)[number]) => ({
    id: e.id, equipmentCode: e.equipmentCode, name: e.name, location: e.location,
    calibrationState: e.calibrationState, calibrationDueDate: e.calibrationDueDate,
    maintenanceDueDate: e.maintenanceDueDate, maintenanceOverdue: e.maintenanceOverdue,
  });
  const calibration = all.filter((e) => !['VALID', 'NOT_REQUIRED'].includes(e.calibrationState)).map(brief);
  const maintenance = all.filter((e) => e.maintenanceDueDate && e.maintenanceDueDate <= soon).map(brief);
  const counts = Object.fromEntries(
    policy.CALIBRATION_STATES.map((s) => [s, all.filter((e) => e.calibrationState === s).length]),
  ) as Record<policy.CalibrationState, number>;
  return {
    today, dueSoonDays: policy.DUE_SOON_DAYS, counts,
    maintenanceCounts: {
      overdue: maintenance.filter((m) => m.maintenanceOverdue).length,
      dueSoon: maintenance.filter((m) => !m.maintenanceOverdue).length,
      underMaintenance: all.filter((e) => e.status === 'UNDER_MAINTENANCE').length,
    },
    calibration, maintenance,
  };
}

/** Machines that may be used for a test ending on the given date. */
export async function usableEquipment(on = todayInIndia()) {
  const rows = await prisma.equipment.findMany({
    where: { deletedAt: null, status: 'ACTIVE' }, orderBy: { equipmentCode: 'asc' },
  });
  return rows.map((r) => toEquipmentDto(r, todayInIndia()))
    .filter((e) => !policy.blockReasons(e, on).length);
}

const BLOCK_TEXT: Record<policy.BlockReason, string> = {
  STATUS_NOT_ACTIVE: 'the equipment is not active',
  NOT_CALIBRATED: 'it has never been calibrated',
  CALIBRATION_FAILED: 'its last calibration failed',
  RECALIBRATION_REQUIRED: 'it must be recalibrated after maintenance',
  CALIBRATION_EXPIRED: 'its calibration expires before the end of the job',
};

/**
 * Guard for booking equipment on a test job. It locks the equipment row until the
 * caller's transaction ends. Test job creation (Phase 5) must call this.
 */
export async function assertEquipmentUsable(db: Db, equipmentId: number, onDate: string) {
  const e = toEquipmentDto(await lockEquipment(db, equipmentId), todayInIndia());
  const reasons = policy.blockReasons(e, onDate);
  if (reasons.length) {
    throw conflict(`${e.equipmentCode} cannot be used: ${reasons.map((r) => BLOCK_TEXT[r]).join('; ')}`);
  }
  return e;
}

export async function getEquipment(actor: AuthUser, id: number) {
  const row = await findEquipment(prisma, id);
  const equipmentId = row.id;
  const person = { select: { fullName: true } } as const;
  const [calibrations, maintenance, events] = await Promise.all([
    prisma.equipmentCalibration.findMany({
      where: { equipmentId }, include: { recorder: person, voider: person },
      orderBy: [{ calibrationDate: 'desc' }, { id: 'desc' }],
    }),
    prisma.equipmentMaintenance.findMany({
      where: { equipmentId }, include: { creator: person }, orderBy: [{ scheduledDate: 'desc' }, { id: 'desc' }],
    }),
    prisma.equipmentEvent.findMany({ where: { equipmentId }, include: { performer: person }, orderBy: { id: 'desc' } }),
  ]);
  const has = (p: string) => actor.permissions.includes(p);
  const live = row.status !== 'RETIRED';
  return {
    ...toEquipmentDto(row, todayInIndia()),
    calibrations: calibrations.map(toCalibrationDto),
    maintenance: maintenance.map((m) => ({
      ...toMaintenanceDto(m),
      actions: has('equipment.maintain') && live ? policy.maintenanceActions(m.status) : [],
    })),
    events: events.map(toEventDto),
    allowed: {
      edit: has('equipment.manage') && live,
      statusTargets: has('equipment.manage') ? policy.manualStatusTargets(row.status) : [],
      delete: has('equipment.manage') && !calibrations.length && !maintenance.length,
      calibrate: has('equipment.calibrate') && live,
      voidCalibration: has('equipment.manage'),
      maintain: has('equipment.maintain') && live,
    },
  };
}

export async function findByCode(code: string) {
  const row = await prisma.equipment.findFirst({ where: { equipmentCode: code, deletedAt: null }, select: { id: true } });
  if (!row) throw notFound('Equipment');
  return { id: Number(row.id) };
}

/** The QR holds only a link; signing in is still required to see data. */
export async function equipmentQr(id: number) {
  const row = await findEquipment(prisma, id);
  const text = `${env.APP_URL.replace(/\/$/, '')}/equipment/code/${row.equipmentCode}`;
  return { text, dataUrl: await QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 2, width: 320 }) };
}

const columns = (v: z.output<typeof updateEquipmentSchema> | z.output<typeof createEquipmentSchema>) => ({
  name: v.name, category: v.category || null, make: v.make, model: v.model, serialNumber: v.serialNumber,
  location: v.location, rangeAccuracy: v.rangeAccuracy || null, commissionedOn: toDbDate(v.commissionedOn),
  remarks: v.remarks || null, calibrationRequired: v.calibrationRequired,
  calibrationIntervalMonths: v.calibrationIntervalMonths, maintenanceIntervalMonths: v.maintenanceIntervalMonths,
});

export async function createEquipment(actor: AuthUser, input: z.output<typeof createEquipmentSchema>, meta: RequestMeta) {
  try {
    return await prisma.$transaction(async (db) => {
      if (await db.equipment.findUnique({ where: { equipmentCode: input.equipmentCode } })) throw duplicateCode();
      const row = await db.equipment.create({ data: { ...columns(input), equipmentCode: input.equipmentCode } });
      await addEvent(db, row, actor, 'CREATED', null);
      const dto = await snapshot(db, row.id);
      await writeAudit(db, meta, { userId: actor.id, action: 'CREATE', entityType: 'equipment', entityId: dto.id, newValue: dto });
      return { id: dto.id };
    });
  } catch (e) {
    // Two people saving the same new ID at once: the unique index decides.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw duplicateCode();
    throw e;
  }
}

export async function updateEquipment(
  actor: AuthUser, id: number, input: z.output<typeof updateEquipmentSchema>, meta: RequestMeta,
) {
  await prisma.$transaction(async (db) => {
    const row = await lockEquipment(db, id);
    if (row.status === 'RETIRED') throw conflict('Retired equipment cannot be edited');
    if (row.version !== input.version) throw stale();
    const before = await snapshot(db, row.id);
    const updated = await db.equipment.update({ where: { id: row.id }, data: { ...columns(input), version: { increment: 1 } } });
    const note = row.calibrationRequired !== updated.calibrationRequired
      ? `Calibration required changed to ${updated.calibrationRequired ? 'Yes' : 'No'}`
      : null;
    await addEvent(db, updated, actor, 'UPDATED', note);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'UPDATE', entityType: 'equipment', entityId: id,
      oldValue: before, newValue: await snapshot(db, row.id),
    });
  });
  return { id };
}

export async function changeStatus(actor: AuthUser, id: number, input: z.output<typeof statusChangeSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockEquipment(db, id);
    if (row.version !== input.version) throw stale();
    if (!policy.manualStatusTargets(row.status).includes(input.status)) {
      throw conflict('This status change is not allowed');
    }
    if (input.status === 'RETIRED') {
      const open = await db.equipmentMaintenance.count({
        where: { equipmentId: row.id, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
      });
      if (open) throw conflict('Complete or cancel the open maintenance records before retiring this equipment');
      const jobs = await db.testJobEquipment.count({
        where: { equipmentId: row.id, deletedAt: null, job: { is: { deletedAt: null, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } } },
      });
      if (jobs) throw conflict('This equipment is assigned to open test jobs. Change those jobs before retiring it.');
    }
    const updated = await db.equipment.update({
      where: { id: row.id }, data: { status: input.status, version: { increment: 1 } },
    });
    await addEvent(db, updated, actor, 'STATUS_CHANGED', input.reason, updated.status, row.status);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'STATUS_CHANGE', entityType: 'equipment', entityId: id,
      oldValue: { status: row.status }, newValue: { status: input.status, reason: input.reason },
    });
  });
  return { id };
}

/** Only for a wrong entry. Equipment with any record must be retired instead. */
export async function deleteEquipment(actor: AuthUser, id: number, reason: string, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const row = await lockEquipment(db, id);
    if (row.version !== version) throw stale();
    const records =
      (await db.equipmentCalibration.count({ where: { equipmentId: row.id } })) +
      (await db.equipmentMaintenance.count({ where: { equipmentId: row.id } }));
    if (records) throw conflict('Equipment with calibration or maintenance records cannot be deleted. Retire it instead.');
    if (await db.testJobEquipment.count({ where: { equipmentId: row.id } })) {
      throw conflict('This equipment is in the test job history and cannot be deleted. Retire it instead.');
    }
    if (await db.reportEquipment.count({ where: { equipmentId: row.id } })) {
      throw conflict('This equipment is named in a test report and cannot be deleted. Retire it instead.');
    }
    const before = await snapshot(db, row.id);
    const updated = await db.equipment.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
    await addEvent(db, updated, actor, 'DELETED', reason);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'DELETE', entityType: 'equipment', entityId: id, oldValue: before, newValue: { reason },
    });
  });
}
