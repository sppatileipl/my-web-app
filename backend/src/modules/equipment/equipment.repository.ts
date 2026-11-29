/** Shared database access: row locking, history rows and the cached summary columns. */
import { Equipment } from '@prisma/client';
import { Db } from '../../lib/prisma';
import { notFound } from '../../lib/errors';
import { AuthUser } from '../../lib/context';
import { day } from './equipment.dto';
import { deriveSummary } from './equipment.policy';

export const toDbDate = (v: string | null) => (v ? new Date(`${v}T00:00:00Z`) : null);

export async function findEquipment(db: Db, id: number): Promise<Equipment> {
  const row = await db.equipment.findFirst({ where: { id: BigInt(id), deletedAt: null } });
  if (!row) throw notFound('Equipment');
  return row;
}

/**
 * Every change to a machine or its records locks the equipment row first, so a
 * calibration, a maintenance step and (later) a job booking cannot race.
 */
export async function lockEquipment(db: Db, id: number): Promise<Equipment> {
  await db.$queryRaw`SELECT id FROM equipment WHERE id = ${BigInt(id)} FOR UPDATE`;
  return findEquipment(db, id);
}

export const addEvent = (
  db: Db, equipment: Equipment, actor: AuthUser, eventType: string, details: string | null,
  toStatus: string = equipment.status, fromStatus: string | null = null,
) =>
  db.equipmentEvent.create({
    data: {
      equipmentId: equipment.id, eventType, fromStatus, toStatus,
      details: details?.slice(0, 1000) ?? null, performedBy: BigInt(actor.id),
    },
  });

/** Recalculates the cached columns. Must run in the transaction that changed a record. */
export async function refreshSummary(db: Db, equipmentId: bigint) {
  const [calibrations, maintenance] = await Promise.all([
    db.equipmentCalibration.findMany({ where: { equipmentId, voidedAt: null } }),
    db.equipmentMaintenance.findMany({ where: { equipmentId } }),
  ]);
  const s = deriveSummary(
    calibrations.map((c) => ({
      id: Number(c.id), calibrationDate: day(c.calibrationDate)!, nextDueDate: day(c.nextDueDate),
      result: c.result, createdAt: c.createdAt,
    })),
    maintenance.map((m) => ({
      maintenanceType: m.maintenanceType, status: m.status, scheduledDate: day(m.scheduledDate)!,
      completedOn: day(m.completedOn), completedAt: m.completedAt, nextDueDate: day(m.nextDueDate),
      recalibrationRequired: m.recalibrationRequired,
    })),
  );
  return db.equipment.update({
    where: { id: equipmentId },
    data: {
      lastCalibrationDate: toDbDate(s.lastCalibrationDate),
      calibrationResult: s.calibrationResult,
      calibrationDueDate: toDbDate(s.calibrationDueDate),
      recalibrationPending: s.recalibrationPending,
      maintenanceDueDate: toDbDate(s.maintenanceDueDate),
    },
  });
}
