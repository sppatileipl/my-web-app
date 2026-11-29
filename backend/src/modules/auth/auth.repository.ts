import { prisma } from '../../lib/prisma';
import { AuthUser } from '../../lib/context';

const userInclude = {
  role: { include: { permissions: { include: { permission: true } } } },
  department: true,
} as const;

export const findByEmail = (email: string) =>
  prisma.user.findFirst({ where: { email, deletedAt: null }, include: userInclude });

export async function loadSessionUser(userId: number, sessionId: string): Promise<AuthUser | null> {
  if (!Number.isSafeInteger(userId) || !/^[0-9a-f-]{36}$/i.test(sessionId)) return null;
  const live = await prisma.refreshToken.findFirst({
    where: { userId: BigInt(userId), sessionId, revokedAt: null, usedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  if (!live) return null;
  const u = await prisma.user.findFirst({
    where: { id: BigInt(userId), status: 'ACTIVE', deletedAt: null },
    include: userInclude,
  });
  return u ? toAuthUser(u, sessionId) : null;
}

type UserWithAccess = NonNullable<Awaited<ReturnType<typeof findByEmail>>>;

export function toAuthUser(u: UserWithAccess, sessionId: string): AuthUser {
  return {
    id: Number(u.id),
    fullName: u.fullName,
    email: u.email,
    roleCode: u.role.code,
    roleName: u.role.name,
    departmentId: u.departmentId === null ? null : Number(u.departmentId),
    departmentName: u.department?.name ?? null,
    language: u.language,
    mustChangePassword: u.mustChangePassword,
    sessionId,
    permissions: u.role.permissions.map((rp) => rp.permission.code),
  };
}
