import { z } from 'zod';

/** Shape only. Each value is checked against the rule of its setting. */
export const settingsUpdateSchema = z.object({
  values: z.record(z.string().max(60), z.union([z.string().max(2000), z.number(), z.null()]))
    .refine((v) => Object.keys(v).length > 0 && Object.keys(v).length <= 20, 'Send between 1 and 20 settings'),
}).strict();
