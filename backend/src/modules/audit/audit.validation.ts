import { z } from 'zod';
import { pageQuery } from '../../lib/http';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((s) => {
    const t = Date.parse(`${s}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
  }, 'Enter a valid date');
const positive = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const filterShape = {
  action: z.string().trim().max(40).optional(),
  entityType: z.string().trim().max(40).optional(),
  entityId: positive.optional(),
  userId: positive.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
};

export const auditListQuery = pageQuery.extend({
  ...filterShape,
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const auditExportQuery = z.object({ ...filterShape, format: z.enum(['xlsx', 'csv']).default('xlsx') });
