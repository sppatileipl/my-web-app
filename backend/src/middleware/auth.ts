import { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { PermissionCode } from '../config/permissions';
import { forbidden, unauthorized, AppError } from '../lib/errors';
import { loadSessionUser } from '../modules/auth/auth.repository';

/**
 * The user, role and permissions are re-read on every request, so deactivation,
 * logout and permission changes take effect immediately.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.get('authorization');
    if (!header?.startsWith('Bearer ')) throw unauthorized();
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'testlab' }) as jwt.JwtPayload;
    } catch {
      throw unauthorized();
    }
    const user = await loadSessionUser(Number(payload.sub), String(payload.sid));
    if (!user) throw unauthorized();
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
};

/** Blocks everything except the auth endpoints until a temporary password is replaced. */
export const requirePasswordChanged: RequestHandler = (req, _res, next) => {
  if (req.user?.mustChangePassword) {
    return next(new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your temporary password to continue'));
  }
  next();
};

export const requirePermission =
  (...codes: PermissionCode[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!codes.every((c) => req.user!.permissions.includes(c))) return next(forbidden());
    next();
  };
