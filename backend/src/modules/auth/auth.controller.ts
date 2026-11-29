import { Request, Response } from 'express';
import { env } from '../../config/env';
import { parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { unauthorized } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import * as service from './auth.service';
import * as v from './auth.validation';

const COOKIE = 'tl_refresh';
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: env.COOKIE_SECURE, path: '/api/v1/auth' };

function sendSession(res: Response, s: Awaited<ReturnType<typeof service.login>>) {
  res.cookie(COOKIE, s.refreshToken, { ...cookieOptions, expires: s.refreshExpiresAt });
  res.json({ data: { accessToken: s.accessToken, user: s.user } });
}

export async function login(req: Request, res: Response) {
  const body = parse(v.loginSchema, req.body);
  sendSession(res, await service.login(body.email, body.password, requestMeta(req)));
}

export async function refresh(req: Request, res: Response) {
  const token = req.cookies?.[COOKIE];
  if (typeof token !== 'string') throw unauthorized();
  sendSession(res, await service.refresh(token, requestMeta(req)));
}

export async function logout(req: Request, res: Response) {
  const token = req.cookies?.[COOKIE];
  if (typeof token === 'string') await service.logout(token, requestMeta(req));
  res.clearCookie(COOKIE, cookieOptions).status(204).end();
}

export async function forgot(req: Request, res: Response) {
  const { email } = parse(v.forgotSchema, req.body);
  // Not awaited: timing and errors must not reveal whether the account exists.
  service.forgotPassword(email, requestMeta(req)).catch((e) => console.error('Password reset failed:', e));
  res.json({ data: { message: 'If the account exists, a reset link has been sent.' } });
}

export async function reset(req: Request, res: Response) {
  const body = parse(v.resetSchema, req.body);
  await service.resetPassword(body.token, body.newPassword, requestMeta(req));
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  const { sessionId: _hidden, ...user } = req.user!;
  res.json({ data: user });
}

export async function changePassword(req: Request, res: Response) {
  const body = parse(v.changePasswordSchema, req.body);
  await service.changePassword(req.user!, body.currentPassword, body.newPassword, requestMeta(req));
  res.status(204).end();
}

export async function preferences(req: Request, res: Response) {
  const { language } = parse(v.preferencesSchema, req.body);
  await prisma.user.update({ where: { id: BigInt(req.user!.id) }, data: { language } });
  res.status(204).end();
}
