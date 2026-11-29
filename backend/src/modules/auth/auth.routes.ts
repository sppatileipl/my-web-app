import { Router, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { forbidden } from '../../lib/errors';
import * as c from './auth.controller';

const limiter = (limit: number) =>
  rateLimit({
    windowMs: 15 * 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Try again later.' } },
  });

/** CSRF defence for cookie-based endpoints, in addition to SameSite=Strict. */
const requireAppHeader: RequestHandler = (req, _res, next) =>
  req.get('x-requested-with') === 'testlab' ? next() : next(forbidden('Missing application header'));

export const authRoutes = Router();
authRoutes.post('/login', limiter(30), asyncHandler(c.login));
authRoutes.post('/refresh', requireAppHeader, asyncHandler(c.refresh));
authRoutes.post('/logout', requireAppHeader, asyncHandler(c.logout));
authRoutes.post('/forgot-password', limiter(5), asyncHandler(c.forgot));
authRoutes.post('/reset-password', limiter(10), asyncHandler(c.reset));
authRoutes.get('/me', authenticate, asyncHandler(c.me));
authRoutes.post('/change-password', authenticate, limiter(10), asyncHandler(c.changePassword));
authRoutes.patch('/preferences', authenticate, asyncHandler(c.preferences));
