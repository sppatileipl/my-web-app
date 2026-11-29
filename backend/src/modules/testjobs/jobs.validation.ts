import { z } from 'zod';
import { pageQuery } from '../../lib/http';
import { isoDate } from '../equipment/equipment.validation';
import { evaluateSchema } from '../testmaster/testmaster.validation';
import { todayInIndia } from '../requests/requests.policy';
import { daysBetween, JOB_STATUSES, LOG_CONDITIONS, MAX_JOB_DAYS, MAX_JOB_EQUIPMENT } from './jobs.policy';

const id = z.number().int().positive();
const queryId = z.coerce.number().int().positive();
const reason = z.string().trim().min(3, 'Give a reason').max(500);

const plan = {
  engineerId: id,
  plannedStart: isoDate,
  plannedEnd: isoDate,
  equipmentIds: z.array(id).max(MAX_JOB_EQUIPMENT)
    .refine((v) => new Set(v).size === v.length, 'The same equipment is listed twice'),
  instructions: z.string().trim().max(2000).nullable(),
};
const dates = (v: { plannedStart: string; plannedEnd: string }, ctx: z.RefinementCtx) => {
  const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['plannedEnd'], message });
  if (v.plannedEnd < v.plannedStart) issue('The end date is before the start date');
  else if (daysBetween(v.plannedStart, v.plannedEnd) > MAX_JOB_DAYS) issue(`A job can be at most ${MAX_JOB_DAYS} days long`);
  if (v.plannedEnd < todayInIndia()) issue('The planned end date cannot be in the past');
};

export const createJobSchema = z.object({ ...plan, sampleId: id, templateId: id }).strict().superRefine(dates);
export const updateJobSchema = z.object({ ...plan, version: id }).strict().superRefine(dates);
export const timerSchema = z.object({ action: z.enum(['start', 'stop']), version: id }).strict();
export const resultsSchema = evaluateSchema.extend({
  rows: evaluateSchema.shape.rows.refine(
    (r) => new Set(r.map((x) => x.label.toLowerCase())).size === r.length, 'Row names must be different'),
  remarks: z.string().trim().max(2000).nullable(),
  version: id,
}).strict();
export const versionSchema = z.object({ version: id }).strict();
export const reasonSchema = z.object({ reason, version: id }).strict();
export const logSchema = z.object({
  loggedOn: isoDate.refine((v) => v <= todayInIndia(), 'The date cannot be in the future'),
  counter: z.number().int().min(0).max(999_999_999_999).nullable(),
  condition: z.enum(LOG_CONDITIONS),
  remarks: z.string().trim().min(2, 'Describe what was seen').max(500),
}).strict();

export const jobListQuery = pageQuery.extend({
  status: z.enum(JOB_STATUSES).optional(),
  verdict: z.enum(['PASS', 'FAIL', 'OBSERVATION', 'NA']).optional(),
  engineerId: queryId.optional(),
  equipmentId: queryId.optional(),
  sampleId: queryId.optional(),
  mine: z.enum(['true', 'false']).default('false'),
  overdue: z.enum(['true', 'false']).default('false'),
  sortBy: z.enum(['jobNumber', 'plannedStart', 'plannedEnd', 'status']).default('jobNumber'),
});
export const calendarQuery = z.object({
  from: isoDate, to: isoDate, engineerId: queryId.optional(), equipmentId: queryId.optional(),
}).refine((v) => v.to >= v.from && daysBetween(v.from, v.to) <= 62, { path: ['to'], message: 'Choose at most 62 days' });
export const conflictQuery = z.object({
  from: isoDate, to: isoDate, engineerId: queryId.optional(),
  equipmentIds: z.string().regex(/^\d+(,\d+){0,9}$/).optional(),
  excludeJobId: queryId.optional(),
});
export const childParams = z.object({ id: queryId, childId: queryId });
