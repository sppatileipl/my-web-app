/**
 * Request limits per signed-in user. The sign-in and password routes have their own,
 * stricter limits by address (auth.routes.ts). These run after authentication, so each
 * person has their own budget even when the whole office shares one network address.
 */
import { Request } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const byUser = (req: Request) => (req.user ? `user:${req.user.id}` : `ip:${req.ip ?? ''}`);

export function userLimiter(limit: number, windowMs: number, message: string) {
  return rateLimit({
    windowMs, limit, keyGenerator: byUser, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message } },
  });
}

/** Every API call. Generous: a dashboard loads many lists at once. */
export const apiLimiter = userLimiter(env.API_RATE_LIMIT_PER_MINUTE, 60_000,
  'Too many requests. Wait a minute and try again.');

/** PDF printing, QR labels, CSV imports and exports share one smaller budget. */
export const heavyLimiter = userLimiter(env.HEAVY_RATE_LIMIT_PER_5_MINUTES, 5 * 60_000,
  'Too many PDF, import or export requests. Wait a few minutes and try again.');

/** Paths (prefixes under /api/v1) that use the heavy budget. */
export const HEAVY_PATHS = [
  '/reports/quick', '/reports/:id/preview', '/reports/:id/generate', '/reports/:id/approve', '/reports/:id/issue',
  '/samples/:id/qr',
  '/analytics/export', '/audit-logs/export',
  '/equipment/import', '/products/import', '/test-standards/import',
];
