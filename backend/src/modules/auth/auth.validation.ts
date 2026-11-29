import { z } from 'zod';
import { passwordSchema } from '../../lib/password-policy';

const email = z.string().trim().toLowerCase().email('Enter a valid email').max(160);

export const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required').max(200) }).strict();
export const forgotSchema = z.object({ email }).strict();
export const resetSchema = z.object({ token: z.string().min(20).max(200), newPassword: passwordSchema }).strict();
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1).max(200), newPassword: passwordSchema })
  .strict()
  .refine((v) => v.currentPassword !== v.newPassword, { path: ['newPassword'], message: 'New password must be different' });
export const preferencesSchema = z.object({ language: z.enum(['en', 'mr']) }).strict();
