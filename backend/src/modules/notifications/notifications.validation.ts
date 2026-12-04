import { z } from 'zod';
import { pageQuery } from '../../lib/http';

export const notificationListQuery = pageQuery.extend({ unread: z.enum(['true', 'false']).default('false') });
export const notificationParams = z.object({ id: z.coerce.number().int().positive() });
