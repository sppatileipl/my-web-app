import { z } from 'zod';
import { pageQuery } from '../../lib/http';
import { todayInIndia } from '../requests/requests.policy';
import {
  addDays, addMonths, CALIBRATION_RESULTS, CALIBRATION_STATES, CALIBRATION_TYPES, EQUIPMENT_CODE,
  EQUIPMENT_STATUSES, MAINTENANCE_STATUSES, MAINTENANCE_TYPES,
} from './equipment.policy';

const id = z.number().int().positive();
const text = (min: number, max: number, message: string) => z.string().trim().min(min, message).max(max);
const nullableText = (max: number) => z.string().trim().max(max).nullable();

/** A real calendar date: 2026-02-30 is rejected. */
export const isoDate = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= '1950-01-01' && v <= '2100-12-31';
  }, 'Use a valid date');

const pastDate = isoDate.refine((v) => v <= todayInIndia(), 'The date cannot be in the future');
const interval = z.number().int().min(1, 'At least 1 month').max(120, 'At most 120 months').nullable();

const equipmentFields = {
  name: text(2, 160, 'Name is required'),
  category: nullableText(80),
  make: text(1, 100, 'Make is required'),
  model: text(1, 100, 'Model is required'),
  serialNumber: text(1, 100, 'Serial number is required'),
  location: text(2, 120, 'Location is required'),
  rangeAccuracy: nullableText(300),
  commissionedOn: pastDate.nullable(),
  remarks: nullableText(1000),
  calibrationRequired: z.boolean(),
  calibrationIntervalMonths: interval,
  maintenanceIntervalMonths: interval,
};

const needsInterval = (v: { calibrationRequired: boolean; calibrationIntervalMonths: number | null }) =>
  !v.calibrationRequired || v.calibrationIntervalMonths !== null;
const intervalIssue = { path: ['calibrationIntervalMonths'], message: 'Give the calibration interval' };

export const createEquipmentSchema = z.object({
  ...equipmentFields,
  equipmentCode: z.string().trim().toUpperCase()
    .regex(EQUIPMENT_CODE, '2 to 30 characters: letters, numbers, dot, dash or underscore'),
}).strict().refine(needsInterval, intervalIssue);

export const updateEquipmentSchema = z.object({ ...equipmentFields, version: id }).strict().refine(needsInterval, intervalIssue);

export const statusChangeSchema = z.object({
  status: z.enum(['ACTIVE', 'OUT_OF_SERVICE', 'RETIRED']),
  reason: text(3, 500, 'Give a reason'),
  version: id,
}).strict();

export const deleteEquipmentSchema = z.object({ reason: text(3, 500, 'Give a reason'), version: id }).strict();

export const calibrationSchema = z.object({
  calibrationDate: pastDate,
  nextDueDate: isoDate.nullable(),
  result: z.enum(CALIBRATION_RESULTS),
  calibrationType: z.enum(CALIBRATION_TYPES),
  agency: text(2, 160, 'Who performed the calibration?'),
  certificateNumber: text(1, 100, 'Certificate number is required'),
  referenceStandard: nullableText(200),
  remarks: nullableText(1000),
}).strict().superRefine((v, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  if (v.result !== 'PASS' && !v.remarks?.trim()) issue('remarks', 'Describe the failure or limitation');
  if (v.result === 'FAIL' && v.nextDueDate) issue('nextDueDate', 'A failed calibration has no due date');
  if (v.nextDueDate && v.nextDueDate <= v.calibrationDate) issue('nextDueDate', 'Must be after the calibration date');
  // Skipped when the calibration date itself is already invalid.
  if (v.nextDueDate && /^\d{4}-\d{2}-\d{2}$/.test(v.calibrationDate) && v.nextDueDate > addMonths(v.calibrationDate, 120)) {
    issue('nextDueDate', 'Cannot be more than 10 years after the calibration');
  }
});

export const voidSchema = z.object({ reason: text(3, 500, 'Give a reason') }).strict();

const plan = {
  maintenanceType: z.enum(MAINTENANCE_TYPES),
  scheduledDate: isoDate.refine((v) => v <= addDays(todayInIndia(), 3660), 'The date is too far in the future'),
  description: text(3, 1000, 'Describe the work'),
};
export const createMaintenanceSchema = z.object(plan).strict();
export const updateMaintenanceSchema = z.object({ ...plan, version: id }).strict();

export const maintenanceActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), version: id, startedOn: pastDate }).strict(),
  z.object({
    action: z.literal('complete'), version: id,
    startedOn: pastDate.nullable(),
    completedOn: pastDate,
    actionTaken: text(3, 2000, 'Describe the work done'),
    performedByName: text(2, 160, 'Who did the work?'),
    cost: z.number().min(0).max(9_999_999_999).multipleOf(0.01).nullable(),
    nextDueDate: isoDate.nullable(),
    recalibrationRequired: z.boolean(),
    statusAfter: z.enum(['ACTIVE', 'OUT_OF_SERVICE']),
  }).strict(),
  z.object({ action: z.literal('cancel'), version: id, reason: text(3, 500, 'Give a reason') }).strict(),
]);

export const equipmentListQuery = pageQuery.extend({
  status: z.enum(EQUIPMENT_STATUSES).optional(),
  calibrationState: z.enum(CALIBRATION_STATES).optional(),
  sortBy: z.enum(['equipmentCode', 'name', 'location', 'status', 'calibrationDueDate', 'maintenanceDueDate'])
    .default('equipmentCode'),
});

const recordQuery = pageQuery.extend({
  from: isoDate.optional(),
  to: isoDate.optional(),
  equipmentId: z.coerce.number().int().positive().optional(),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});
export const calibrationListQuery = recordQuery.extend({
  result: z.enum(CALIBRATION_RESULTS).optional(),
  includeVoided: z.enum(['true', 'false']).default('false'),
});
export const maintenanceListQuery = recordQuery.extend({
  status: z.enum(MAINTENANCE_STATUSES).optional(),
  maintenanceType: z.enum(MAINTENANCE_TYPES).optional(),
  overdueOnly: z.enum(['true', 'false']).default('false'),
});

export const usableQuery = z.object({
  on: isoDate.refine((v) => v >= todayInIndia(), 'Use today or a later date').optional(),
});
export const codeParam = z.object({ code: z.string().trim().toUpperCase().regex(EQUIPMENT_CODE, 'Invalid equipment code') });
export const importQuery = z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/, 'Preview the file first') });
export const recordParams = z.object({
  id: z.coerce.number().int().positive(),
  recordId: z.coerce.number().int().positive(),
});
