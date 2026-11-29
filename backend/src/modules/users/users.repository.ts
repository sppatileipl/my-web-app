import { Prisma } from '@prisma/client';
import { prisma, Db } from '../../lib/prisma';

/** Explicit select: password hash and lockout fields never leave the database. */
export const publicSelect = {
  id: true, employeeCode: true, fullName: true, email: true, status: true, lastLoginAt: true, createdAt: true,
  role: { select: { id: true, code: true, name: true } },
  department: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

export type PublicUserRow = Prisma.UserGetPayload<{ select: typeof publicSelect }>;

export const toDto = (u: PublicUserRow) => ({
  id: Number(u.id), employeeCode: u.employeeCode, fullName: u.fullName, email: u.email, status: u.status,
  lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
  role: { id: Number(u.role.id), code: u.role.code, name: u.role.name },
  department: u.department ? { id: Number(u.department.id), name: u.department.name } : null,
});

export const list = (where: Prisma.UserWhereInput, orderBy: Prisma.UserOrderByWithRelationInput, skip: number, take: number) =>
  Promise.all([
    prisma.user.findMany({ where, orderBy: [orderBy, { id: 'asc' }], skip, take, select: publicSelect }),
    prisma.user.count({ where }),
  ]);

export const findLive = (db: Db, id: number) =>
  db.user.findFirst({ where: { id: BigInt(id), deletedAt: null }, select: publicSelect });

export const roleWithPermissions = (db: Db, id: number) =>
  db.role.findUnique({ where: { id: BigInt(id) }, include: { permissions: { include: { permission: true } } } });
