import { z } from 'zod';
import { pageQuery } from '../../lib/http';

/** Empty strings are stored as NULL; omitted fields stay untouched on update. */
const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().optional().transform((v) => (v === '' ? null : v));

const code = (max: number) =>
  z.string().trim().toUpperCase().min(2, 'Code is required').max(max)
    .regex(/^[A-Z0-9_./-]+$/, 'Use letters, numbers and - _ . /');
const name = z.string().trim().min(2, 'Name is required').max(160);
const status = z.enum(['ACTIVE', 'INACTIVE']);

const customerFields = {
  code: code(20), name,
  contactPerson: optionalText(120),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email').max(160)])
    .nullable().optional().transform((v) => (v === '' ? null : v)),
  phone: optionalText(30),
};
const productFields = { code: code(40), name, category: optionalText(80) };

export const createCustomerSchema = z.object({ ...customerFields, status: status.default('ACTIVE') }).strict();
export const updateCustomerSchema = z.object({ ...customerFields, status }).partial().strict();
export const createProductSchema = z.object({ ...productFields, status: status.default('ACTIVE') }).strict();
export const updateProductSchema = z.object({ ...productFields, status }).partial().strict();

export const masterListQuery = pageQuery.extend({
  status: status.optional(),
  sortBy: z.enum(['code', 'name']).default('name'),
});
