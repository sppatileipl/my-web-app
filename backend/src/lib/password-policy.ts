import { z } from 'zod';

/** bcrypt only uses the first 72 bytes, so longer passwords are rejected. */
export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password is too long (maximum 72 bytes)')
  .refine((v) => /[a-z]/.test(v), 'Include a lowercase letter')
  .refine((v) => /[A-Z]/.test(v), 'Include an uppercase letter')
  .refine((v) => /\d/.test(v), 'Include a number')
  .refine((v) => /[^A-Za-z0-9]/.test(v), 'Include a special character');
