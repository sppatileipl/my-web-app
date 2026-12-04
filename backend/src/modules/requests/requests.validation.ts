import { z } from 'zod';
import { pageQuery } from '../../lib/http';
import { ACTIONS, REMARKS_REQUIRED, STATUSES } from './requests.policy';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Use a valid date');
const id = z.number().int().positive();
const priority = z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']);

const fields = {
  departmentId: id.optional(),
  projectName: z.string().trim().min(2, 'Project name is required').max(160),
  customerId: id.nullable(),
  productId: id,
  sampleDescription: z.string().trim().min(3, 'Describe the sample').max(500),
  sampleQuantity: z.number().int().min(1, 'At least 1').max(100000),
  testsRequired: z.string().trim().min(3, 'List the tests required').max(2000),
  priority,
  requiredDate: isoDate,
  remarks: z.string().trim().max(2000).nullable(),
};

export const createRequestSchema = z.object(fields).strict();
export const updateRequestSchema = z.object({ ...fields, version: id }).strict();

export const actionSchema = z
  .object({ action: z.enum(ACTIONS), version: id, remarks: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => !REMARKS_REQUIRED.includes(v.action) || (v.remarks?.length ?? 0) >= 3,
    { path: ['remarks'], message: 'Give a reason (at least 3 characters)' });

export const commentSchema = z.object({ body: z.string().trim().min(1, 'Comment is empty').max(2000) }).strict();

export const requestListQuery = pageQuery.extend({
  status: z.enum(STATUSES).optional(),
  priority: priority.optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  view: z.enum(['all', 'mine', 'to_approve', 'overdue']).default('all'),
  sortBy: z.enum(['requestNumber', 'projectName', 'requiredDate', 'status', 'createdAt']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const attachmentParams = z.object({
  id: z.coerce.number().int().positive(),
  attachmentId: z.coerce.number().int().positive(),
});

export const productOptionsQuery = z.object({ q: z.string().trim().max(60).default('') });
