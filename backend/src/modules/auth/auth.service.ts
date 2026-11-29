import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { prisma, Db } from '../../lib/prisma';
import { AppError, badRequest, unauthorized } from '../../lib/errors';
import { randomToken, sha256 } from '../../lib/tokens';
import { sendPasswordReset } from '../../lib/mailer';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { findByEmail, loadSessionUser } from './auth.repository';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
// Compared against when the email is unknown, to keep response times similar.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

const signAccess = (userId: number, sid: string) =>
  jwt.sign({ sid }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256', issuer: 'testlab', subject: String(userId), expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  });

async function issueRefresh(db: Db, userId: bigint, sessionId: string, meta: RequestMeta, expiresAt: Date) {
  const token = randomToken();
  await db.refreshToken.create({
    data: { userId, sessionId, tokenHash: sha256(token), expiresAt, ipAddress: meta.ip, userAgent: meta.userAgent },
  });
  return token;
}

async function buildSession(userId: number, sid: string, refreshToken: string, refreshExpiresAt: Date) {
  const user = await loadSessionUser(userId, sid);
  if (!user) throw unauthorized();
  const { sessionId: _hidden, ...safeUser } = user;
  return { accessToken: signAccess(userId, sid), refreshToken, refreshExpiresAt, user: safeUser };
}

export async function login(email: string, password: string, meta: RequestMeta) {
  const user = await findByEmail(email);
  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  const locked = !!user?.lockedUntil && user.lockedUntil > new Date();
  // One message for every failure, so accounts cannot be discovered.
  const failure = new AppError(401, 'LOGIN_FAILED',
    'Sign-in failed. Check your details, or wait 15 minutes after repeated attempts. Contact your administrator if it continues.');

  if (!user || !passwordOk || locked || user.status !== 'ACTIVE') {
    await prisma.$transaction(async (db) => {
      if (user && !passwordOk && !locked) {
        const updated = await db.user.update({ where: { id: user.id }, data: { failedLoginAttempts: { increment: 1 } } });
        if (updated.failedLoginAttempts >= MAX_FAILED) {
          await db.user.update({
            where: { id: user.id },
            data: { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000), failedLoginAttempts: 0 },
          });
        }
      }
      await writeAudit(db, meta, {
        userId: user ? Number(user.id) : null, action: 'LOGIN_FAILED', entityType: 'user',
        entityId: user ? Number(user.id) : null, newValue: { email },
      });
    });
    throw failure;
  }

  const sid = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  const refresh = await prisma.$transaction(async (db) => {
    await db.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
    const token = await issueRefresh(db, user.id, sid, meta, expiresAt);
    await writeAudit(db, meta, { userId: Number(user.id), action: 'LOGIN', entityType: 'user', entityId: Number(user.id) });
    return token;
  });
  return buildSession(Number(user.id), sid, refresh, expiresAt);
}

/** Rotates the refresh token. Replaying a used token revokes the whole session. */
export async function refresh(token: string, meta: RequestMeta) {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!row || row.revokedAt || row.expiresAt <= new Date()) throw unauthorized();
  if (row.user.status !== 'ACTIVE' || row.user.deletedAt) throw unauthorized();

  const next = await prisma.$transaction(async (db) => {
    // Conditional update: only one concurrent request can claim a token.
    const claimed = await db.refreshToken.updateMany({
      where: { id: row.id, usedAt: null, revokedAt: null }, data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) return null;
    // The session keeps its original absolute expiry.
    return issueRefresh(db, row.userId, row.sessionId, meta, row.expiresAt);
  });

  if (!next) {
    await prisma.$transaction(async (db) => {
      await db.refreshToken.updateMany({ where: { sessionId: row.sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
      await writeAudit(db, meta, { userId: Number(row.userId), action: 'TOKEN_REUSE', entityType: 'user', entityId: Number(row.userId) });
    });
    throw unauthorized();
  }
  return buildSession(Number(row.userId), row.sessionId, next, row.expiresAt);
}

export async function logout(token: string, meta: RequestMeta) {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row) return;
  await prisma.$transaction(async (db) => {
    await db.refreshToken.updateMany({ where: { sessionId: row.sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
    await writeAudit(db, meta, { userId: Number(row.userId), action: 'LOGOUT', entityType: 'user', entityId: Number(row.userId) });
  });
}

export async function forgotPassword(email: string, meta: RequestMeta) {
  const user = await prisma.user.findFirst({ where: { email, status: 'ACTIVE', deletedAt: null } });
  if (!user) return;
  const token = randomToken();
  await prisma.$transaction(async (db) => {
    await db.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await db.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60_000) },
    });
    await writeAudit(db, meta, { userId: Number(user.id), action: 'PASSWORD_RESET_REQUEST', entityType: 'user', entityId: Number(user.id) });
  });
  // The token sits in the URL fragment, which browsers do not send to servers.
  await sendPasswordReset(user.email, `${env.APP_URL.replace(/\/$/, '')}/reset-password#token=${token}`);
}

export async function resetPassword(token: string, newPassword: string, meta: RequestMeta) {
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.$transaction(async (db) => {
    const row = await db.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    const claimed = row
      ? await db.passwordResetToken.updateMany({
          where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() },
        })
      : { count: 0 };
    if (!row || claimed.count !== 1 || row.user.status !== 'ACTIVE' || row.user.deletedAt) {
      throw badRequest('This reset link is invalid or has expired');
    }
    await db.user.update({
      where: { id: row.userId },
      data: { passwordHash, mustChangePassword: false, failedLoginAttempts: 0, lockedUntil: null },
    });
    await db.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await writeAudit(db, meta, { userId: Number(row.userId), action: 'PASSWORD_RESET', entityType: 'user', entityId: Number(row.userId) });
  });
}

export async function changePassword(actor: AuthUser, currentPassword: string, newPassword: string, meta: RequestMeta) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: BigInt(actor.id) } });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.$transaction(async (db) => {
    await db.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } });
    await db.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    // Sign out every other device; keep the current session.
    await db.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null, sessionId: { not: actor.sessionId } }, data: { revokedAt: new Date() },
    });
    await writeAudit(db, meta, { userId: actor.id, action: 'PASSWORD_CHANGE', entityType: 'user', entityId: actor.id });
  });
}
