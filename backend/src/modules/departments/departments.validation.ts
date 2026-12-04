import { z } from 'zod';
import { pageQuery } from '../../lib/http';

const fields = {
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,20}$/, 'Use 2-20 letters, numbers, - or _'),
  name: z.string().trim().min(2, 'Name is required').max(120),
  requiresHeadApproval: z.boolean(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
};

export const createDepartmentSchema = z.object({
  ...fields,
  requiresHeadApproval: fields.requiresHeadApproval.default(false),
  status: fields.status.default('ACTIVE'),
}).strict();
export const updateDepartmentSchema = z.object(fields).partial().strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export const departmentListQuery = pageQuery.extend({
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  sortBy: z.enum(['code', 'name']).default('name'),
});
