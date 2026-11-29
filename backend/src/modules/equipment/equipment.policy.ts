/** Pure equipment, calibration and maintenance rules. Dates are 'YYYY-MM-DD' strings. */
export const EQUIPMENT_STATUSES = ['ACTIVE', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'] as const;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export const CALIBRATION_RESULTS = ['PASS', 'LIMITED', 'FAIL'] as const;
export const CALIBRATION_TYPES = ['INTERNAL', 'EXTERNAL'] as const;
export const CALIBRATION_STATES = [
  'NOT_REQUIRED', 'NOT_CALIBRATED', 'FAILED', 'RECALIBRATION_REQUIRED', 'OVERDUE', 'DUE_SOON', 'VALID',
] as const;
export type CalibrationState = (typeof CALIBRATION_STATES)[number];

export const MAINTENANCE_TYPES = ['PREVENTIVE', 'BREAKDOWN', 'INSPECTION'] as const;
export const MAINTENANCE_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type MaintenanceAction = 'start' | 'complete' | 'cancel';

export const DUE_SOON_DAYS = 30;
export const EQUIPMENT_CODE = /^[A-Z0-9][A-Z0-9._-]{1,29}$/;
/** Certificates are evidence, so only fixed-layout formats are accepted. */
export const CERTIFICATE_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg'];

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Adds calendar months and clamps to the month end (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

export interface CalibrationFacts {
  calibrationRequired: boolean;
  calibrationResult: string | null;
  calibrationDueDate: string | null;
  recalibrationPending: boolean;
}

/** A calibration stays valid through its due date and is overdue from the next day. */
export function calibrationState(f: CalibrationFacts, today: string): CalibrationState {
  if (!f.calibrationRequired) return 'NOT_REQUIRED';
  if (!f.calibrationResult) return 'NOT_CALIBRATED';
  if (f.calibrationResult === 'FAIL') return 'FAILED';
  if (f.recalibrationPending) return 'RECALIBRATION_REQUIRED';
  if (!f.calibrationDueDate || f.calibrationDueDate < today) return 'OVERDUE';
  return f.calibrationDueDate <= addDays(today, DUE_SOON_DAYS) ? 'DUE_SOON' : 'VALID';
}

export type BlockReason =
  | 'STATUS_NOT_ACTIVE' | 'NOT_CALIBRATED' | 'CALIBRATION_FAILED' | 'RECALIBRATION_REQUIRED' | 'CALIBRATION_EXPIRED';

/**
 * May this equipment be used for a test that ends on `onDate`?
 * Test job scheduling (Phase 5) must pass the planned end date.
 */
export function blockReasons(f: CalibrationFacts & { status: string }, onDate: string): BlockReason[] {
  const reasons: BlockReason[] = [];
  if (f.status !== 'ACTIVE') reasons.push('STATUS_NOT_ACTIVE');
  const state = calibrationState(f, onDate);
  if (state === 'NOT_CALIBRATED') reasons.push('NOT_CALIBRATED');
  if (state === 'FAILED') reasons.push('CALIBRATION_FAILED');
  if (state === 'RECALIBRATION_REQUIRED') reasons.push('RECALIBRATION_REQUIRED');
  if (state === 'OVERDUE') reasons.push('CALIBRATION_EXPIRED');
  return reasons;
}

export interface CalibrationRow { id: number; calibrationDate: string; nextDueDate: string | null; result: string; createdAt: Date }
export interface MaintenanceRow {
  maintenanceType: string; status: string; scheduledDate: string; completedOn: string | null; completedAt: Date | null;
  nextDueDate: string | null; recalibrationRequired: boolean;
}

/** The calibration in force is the newest one by calibration date; `rows` must exclude voided records. */
export function currentCalibration(rows: CalibrationRow[]): CalibrationRow | null {
  return rows.reduce<CalibrationRow | null>((best, r) =>
    !best || r.calibrationDate > best.calibrationDate || (r.calibrationDate === best.calibrationDate && r.id > best.id)
      ? r : best, null);
}

/** Values cached on the equipment row, recalculated after every record change. */
export function deriveSummary(calibrations: CalibrationRow[], maintenance: MaintenanceRow[]) {
  const cal = currentCalibration(calibrations);
  // A repair that affects accuracy is cleared only by a calibration done after it.
  const recalibrationPending = maintenance.some((m) => {
    if (m.status !== 'COMPLETED' || !m.recalibrationRequired) return false;
    if (!cal) return true;
    if (cal.calibrationDate !== m.completedOn) return cal.calibrationDate < m.completedOn!;
    return cal.createdAt <= m.completedAt!;
  });

  // A booked preventive job decides the due date; otherwise the latest completed one does.
  const booked = maintenance
    .filter((m) => m.maintenanceType === 'PREVENTIVE' && (m.status === 'SCHEDULED' || m.status === 'IN_PROGRESS'))
    .map((m) => m.scheduledDate).sort();
  const lastDone = maintenance
    .filter((m) => m.maintenanceType === 'PREVENTIVE' && m.status === 'COMPLETED')
    .sort((a, b) => a.completedOn!.localeCompare(b.completedOn!)).pop();

  return {
    lastCalibrationDate: cal?.calibrationDate ?? null,
    calibrationResult: cal?.result ?? null,
    calibrationDueDate: cal?.nextDueDate ?? null,
    recalibrationPending,
    maintenanceDueDate: booked[0] ?? lastDone?.nextDueDate ?? null,
  };
}

/** UNDER_MAINTENANCE is set and cleared only by maintenance records. RETIRED is final. */
export function manualStatusTargets(status: string): EquipmentStatus[] {
  if (status === 'ACTIVE') return ['OUT_OF_SERVICE', 'RETIRED'];
  if (status === 'OUT_OF_SERVICE') return ['ACTIVE', 'RETIRED'];
  return [];
}

/**
 * A machine that was out of service before the work returns to use only with
 * equipment.manage, so completing maintenance cannot bypass that permission.
 */
export const mayFinishAs = (statusBeforeWork: string, statusAfter: string, permissions: string[]) =>
  !(statusBeforeWork === 'OUT_OF_SERVICE' && statusAfter === 'ACTIVE') || permissions.includes('equipment.manage');

export function maintenanceActions(status: string): MaintenanceAction[] {
  if (status === 'SCHEDULED') return ['start', 'complete', 'cancel'];
  if (status === 'IN_PROGRESS') return ['complete', 'cancel'];
  return [];
}
