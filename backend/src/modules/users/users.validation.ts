import { z } from 'zod';
import { passwordSchema } from '../../lib/password-policy';
import { pageQuery } from '../../lib/http';

const fields = {
  fullName: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(160),
  employeeCode: z.string().trim().max(30).nullable().optional().transform((v) => (v === '' ? null : v)),
  roleId: z.number().int().positive(),
  departmentId: z.number().int().positive().nullable().optional(),
};

export const createUserSchema = z.object({ ...fields, password: passwordSchema }).strict();
export const updateUserSchema = z.object(fields).partial().strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');
export const statusSchema = z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) }).strict();
export const adminResetSchema = z.object({ password: passwordSchema }).strict();

export const userListQuery = pageQuery.extend({
  roleId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  sortBy: z.enum(['fullName', 'email', 'createdAt', 'lastLoginAt']).default('fullName'),
});
