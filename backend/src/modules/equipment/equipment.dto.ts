import { Equipment, EquipmentCalibration, EquipmentEvent, EquipmentMaintenance } from '@prisma/client';
import * as policy from './equipment.policy';

/** @db.Date columns are read as midnight UTC, so the first ten characters are the stored date. */
export const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const calibrationFacts = (e: Equipment) => ({
  calibrationRequired: e.calibrationRequired,
  calibrationResult: e.calibrationResult,
  calibrationDueDate: day(e.calibrationDueDate),
  recalibrationPending: e.recalibrationPending,
});

export const toEquipmentDto = (e: Equipment, today: string) => {
  const facts = calibrationFacts(e);
  const maintenanceDueDate = day(e.maintenanceDueDate);
  return {
    id: Number(e.id), equipmentCode: e.equipmentCode, name: e.name, category: e.category, make: e.make, model: e.model,
    serialNumber: e.serialNumber, location: e.location, rangeAccuracy: e.rangeAccuracy,
    commissionedOn: day(e.commissionedOn), remarks: e.remarks, status: e.status,
    calibrationIntervalMonths: e.calibrationIntervalMonths, maintenanceIntervalMonths: e.maintenanceIntervalMonths,
    ...facts,
    lastCalibrationDate: day(e.lastCalibrationDate),
    calibrationState: policy.calibrationState(facts, today),
    maintenanceDueDate,
    maintenanceOverdue: e.status !== 'RETIRED' && !!maintenanceDueDate && maintenanceDueDate < today,
    blockReasons: policy.blockReasons({ ...facts, status: e.status }, today),
    version: e.version,
  };
};

type Person = { fullName: string };
type EquipmentRef = Pick<Equipment, 'id' | 'equipmentCode' | 'name' | 'location'>;
const ref = (e: EquipmentRef) => ({ id: Number(e.id), equipmentCode: e.equipmentCode, name: e.name, location: e.location });

/** The stored file name is never returned. */
export const toCalibrationDto = (c: EquipmentCalibration & { recorder: Person; voider: Person | null }) => ({
  id: Number(c.id), calibrationDate: day(c.calibrationDate)!, nextDueDate: day(c.nextDueDate), result: c.result,
  calibrationType: c.calibrationType, agency: c.agency, certificateNumber: c.certificateNumber,
  referenceStandard: c.referenceStandard, remarks: c.remarks, recordedBy: c.recorder.fullName, createdAt: c.createdAt,
  certificate: c.certOriginalName ? { name: c.certOriginalName, sizeBytes: c.certSizeBytes! } : null,
  voided: c.voidedAt ? { at: c.voidedAt, by: c.voider?.fullName ?? '', reason: c.voidReason! } : null,
});

export const toCalibrationRowDto = (
  c: EquipmentCalibration & { recorder: Person; voider: Person | null; equipment: EquipmentRef },
) => ({ ...toCalibrationDto(c), equipment: ref(c.equipment) });

export const toMaintenanceDto = (m: EquipmentMaintenance & { creator: Person }) => ({
  id: Number(m.id), maintenanceType: m.maintenanceType, status: m.status, scheduledDate: day(m.scheduledDate)!,
  startedOn: day(m.startedOn), completedOn: day(m.completedOn), description: m.description, actionTaken: m.actionTaken,
  performedByName: m.performedByName, cost: m.cost === null ? null : Number(m.cost), nextDueDate: day(m.nextDueDate),
  recalibrationRequired: m.recalibrationRequired, equipmentStatusBefore: m.equipmentStatusBefore, cancelReason: m.cancelReason, createdBy: m.creator.fullName,
  version: m.version,
});

export const toMaintenanceRowDto = (
  m: EquipmentMaintenance & { creator: Person; equipment: EquipmentRef },
) => ({ ...toMaintenanceDto(m), equipment: ref(m.equipment) });

export const toEventDto = (e: EquipmentEvent & { performer: Person }) => ({
  id: Number(e.id), eventType: e.eventType, fromStatus: e.fromStatus, toStatus: e.toStatus, details: e.details,
  userName: e.performer.fullName, createdAt: e.createdAt,
});
