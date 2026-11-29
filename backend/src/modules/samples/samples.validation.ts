import { z } from 'zod';
import { pageQuery } from '../../lib/http';
import { CONDITIONS, SAMPLE_ACTIONS, SAMPLE_CODE, SAMPLE_STATUSES, SampleAction } from './samples.policy';

const id = z.number().int().positive();
const nullableText = (max: number) => z.string().trim().max(max).nullable();

const details = {
  description: z.string().trim().min(3, 'Describe the sample').max(500),
  quantity: z.number().int().min(1, 'At least 1').max(100000),
  unit: z.string().trim().min(1, 'Unit is required').max(20),
  batchNumber: nullableText(80),
  serialNumbers: nullableText(1000),
  condition: z.enum(CONDITIONS),
  conditionNotes: nullableText(500),
  receivedAt: z.string().datetime({ offset: true, message: 'Use a valid date and time' })
    // Five minutes of tolerance for clock differences.
    .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60_000, 'Receipt time cannot be in the future'),
  receivedFrom: z.string().trim().min(2, 'Who delivered the sample?').max(120),
};

const needsNotes = (v: { condition: string; conditionNotes: string | null }) =>
  v.condition === 'GOOD' || !!v.conditionNotes?.trim();
const notesIssue = { path: ['conditionNotes'], message: 'Describe the problem with the sample' };

export const createSampleSchema = z
  .object({
    ...details,
    requestId: id,
    storageLocation: nullableText(120),
    retestOfCode: z.string().trim().toUpperCase().regex(SAMPLE_CODE, 'Use a code like SMP-2026-0001').nullable(),
    retestReason: nullableText(500),
  })
  .strict()
  .refine(needsNotes, notesIssue)
  .refine((v) => !v.retestOfCode || (v.retestReason?.length ?? 0) >= 3,
    { path: ['retestReason'], message: 'Give the reason for the retest' });

export const updateSampleSchema = z.object({ ...details, version: id }).strict().refine(needsNotes, notesIssue);

const REQUIRED: Record<SampleAction, ('location' | 'handedTo' | 'method' | 'remarks')[]> = {
  store: ['location'], move: ['location'], hold: ['remarks'], release: [], reject: ['remarks'],
  return: ['handedTo'], dispose: ['method', 'remarks'],
};

export const sampleActionSchema = z
  .object({
    action: z.enum(SAMPLE_ACTIONS), version: id,
    location: z.string().trim().max(120).optional(),
    handedTo: z.string().trim().max(120).optional(),
    method: z.string().trim().max(120).optional(),
    referenceNo: z.string().trim().max(80).optional(),
    remarks: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    for (const field of REQUIRED[v.action]) {
      if ((v[field]?.length ?? 0) < 2) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: 'This field is required' });
    }
  });

export const deleteSampleSchema = z
  .object({ reason: z.string().trim().min(3, 'Give a reason').max(500), version: id }).strict();

export const sampleListQuery = pageQuery.extend({
  status: z.enum(SAMPLE_STATUSES).optional(),
  condition: z.enum(CONDITIONS).optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  requestId: z.coerce.number().int().positive().optional(),
  retestOnly: z.enum(['true', 'false']).default('false'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sortBy: z.enum(['sampleCode', 'receivedAt', 'status']).default('receivedAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const codeParam = z.object({ code: z.string().trim().toUpperCase().regex(SAMPLE_CODE, 'Use a code like SMP-2026-0001') });
