import { z } from 'zod';
import { pageQuery } from '../../lib/http';

export const auditListQuery = pageQuery.extend({
  action: z.string().trim().max(40).optional(),
  entityType: z.string().trim().max(40).optional(),
  userId: z.coerce.number().int().positive().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});
