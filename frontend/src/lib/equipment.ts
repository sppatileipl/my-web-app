import { Key } from '../i18n/translations';

export const EQUIPMENT_STATUS_LABEL: Record<string, Key> = {
  ACTIVE: 'equipmentActive', UNDER_MAINTENANCE: 'equipmentUnderMaintenance',
  OUT_OF_SERVICE: 'equipmentOutOfService', RETIRED: 'equipmentRetired',
};
export const EQUIPMENT_STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800', UNDER_MAINTENANCE: 'bg-amber-100 text-amber-900',
  OUT_OF_SERVICE: 'bg-red-100 text-red-800', RETIRED: 'bg-slate-100 text-slate-500',
};
export const CAL_STATE_LABEL: Record<string, Key> = {
  NOT_CALIBRATED: 'calNotCalibrated', FAILED: 'calFailed', RECALIBRATION_REQUIRED: 'calRecalibration',
  OVERDUE: 'calOverdue', DUE_SOON: 'calDueSoon', VALID: 'calValid', NOT_REQUIRED: 'calNotRequired',
};
export const CAL_STATE_STYLE: Record<string, string> = {
  NOT_CALIBRATED: 'bg-red-100 text-red-800', FAILED: 'bg-red-100 text-red-800',
  RECALIBRATION_REQUIRED: 'bg-red-100 text-red-800', OVERDUE: 'bg-red-100 text-red-800',
  DUE_SOON: 'bg-amber-100 text-amber-900', VALID: 'bg-emerald-100 text-emerald-800', NOT_REQUIRED: 'bg-slate-100 text-slate-600',
};
export const BLOCK_LABEL: Record<string, Key> = {
  STATUS_NOT_ACTIVE: 'blockStatus', NOT_CALIBRATED: 'blockNotCalibrated', CALIBRATION_FAILED: 'blockCalFailed',
  RECALIBRATION_REQUIRED: 'blockRecalibration', CALIBRATION_EXPIRED: 'blockExpired',
};
export const RESULT_LABEL: Record<string, Key> = { PASS: 'resultPass', LIMITED: 'resultLimited', FAIL: 'resultFail' };
export const CAL_TYPE_LABEL: Record<string, Key> = { INTERNAL: 'typeInternal', EXTERNAL: 'typeExternal' };
export const MNT_TYPE_LABEL: Record<string, Key> = {
  PREVENTIVE: 'mntPreventive', BREAKDOWN: 'mntBreakdown', INSPECTION: 'mntInspection',
};
export const MNT_STATUS_LABEL: Record<string, Key> = {
  SCHEDULED: 'mntScheduled', IN_PROGRESS: 'mntInProgress', COMPLETED: 'mntCompleted', CANCELLED: 'mntCancelled',
};
export const MNT_STATUS_STYLE: Record<string, string> = {
  SCHEDULED: 'bg-sky-100 text-sky-800', IN_PROGRESS: 'bg-amber-100 text-amber-900',
  COMPLETED: 'bg-emerald-100 text-emerald-800', CANCELLED: 'bg-slate-100 text-slate-500',
};
export const EQUIPMENT_EVENT_LABEL: Record<string, Key> = {
  CREATED: 'evCreated', UPDATED: 'evUpdated', STATUS_CHANGED: 'evStatusChanged',
  CALIBRATION_RECORDED: 'evCalRecorded', CALIBRATION_VOIDED: 'evCalVoided', CERTIFICATE_UPLOADED: 'evCertificate',
  MAINTENANCE_SCHEDULED: 'evMntScheduled', MAINTENANCE_UPDATED: 'evMntUpdated', MAINTENANCE_STARTED: 'evMntStarted',
  MAINTENANCE_COMPLETED: 'evMntCompleted', MAINTENANCE_CANCELLED: 'evMntCancelled',
};
export const CERTIFICATE_ACCEPT = '.pdf,.png,.jpg,.jpeg';

export interface Equipment {
  id: number; equipmentCode: string; name: string; category: string | null; make: string; model: string;
  serialNumber: string; location: string; rangeAccuracy: string | null; commissionedOn: string | null;
  remarks: string | null; status: string; calibrationRequired: boolean; calibrationIntervalMonths: number | null;
  maintenanceIntervalMonths: number | null; lastCalibrationDate: string | null; calibrationResult: string | null;
  calibrationDueDate: string | null; recalibrationPending: boolean; calibrationState: string;
  maintenanceDueDate: string | null; maintenanceOverdue: boolean; blockReasons: string[]; version: number;
}
export interface Calibration {
  id: number; calibrationDate: string; nextDueDate: string | null; result: string; calibrationType: string;
  agency: string; certificateNumber: string; referenceStandard: string | null; remarks: string | null;
  recordedBy: string; createdAt: string; certificate: { name: string; sizeBytes: number } | null;
  voided: { at: string; by: string; reason: string } | null;
}
export type MaintenanceAction = 'start' | 'complete' | 'cancel';
export interface Maintenance {
  id: number; maintenanceType: string; status: string; scheduledDate: string; startedOn: string | null;
  completedOn: string | null; description: string; actionTaken: string | null; performedByName: string | null;
  cost: number | null; nextDueDate: string | null; recalibrationRequired: boolean; cancelReason: string | null;
  equipmentStatusBefore: string | null;
  createdBy: string; version: number;
}
export interface EquipmentRef { id: number; equipmentCode: string; name: string; location: string }
export type CalibrationRow = Calibration & { equipment: EquipmentRef };
export type MaintenanceRow = Maintenance & { equipment: EquipmentRef };

export interface EquipmentDetail extends Equipment {
  calibrations: Calibration[];
  maintenance: (Maintenance & { actions: MaintenanceAction[] })[];
  events: {
    id: number; eventType: string; fromStatus: string | null; toStatus: string; details: string | null;
    userName: string; createdAt: string;
  }[];
  allowed: {
    edit: boolean; statusTargets: string[]; delete: boolean; calibrate: boolean; voidCalibration: boolean; maintain: boolean;
  };
}

export interface AlertItem {
  id: number; equipmentCode: string; name: string; location: string; calibrationState: string;
  calibrationDueDate: string | null; maintenanceDueDate: string | null; maintenanceOverdue: boolean;
}
export interface Alerts {
  today: string; dueSoonDays: number; counts: Record<string, number>;
  maintenanceCounts: { overdue: number; dueSoon: number; underMaintenance: number };
  calibration: AlertItem[]; maintenance: AlertItem[];
}

/** Today's calendar date in India, as used by date inputs. */
export const todayInput = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** Every query that can change after an equipment, calibration or maintenance write. */
export const EQUIPMENT_QUERY_KEYS = ['equipment', 'equipment-detail', 'equipment-alerts', 'calibrations', 'maintenance'];
