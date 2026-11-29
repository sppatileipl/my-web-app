import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { asyncHandler, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { auditListQuery } from './audit.validation';

/** Read-only by design: there are no create, update or delete routes. */
export const auditRoutes = Router();

auditRoutes.get('/', requirePermission('audit.view'), asyncHandler(async (req, res) => {
  const q = parse(auditListQuery, req.query);
  const where: Prisma.AuditLogWhereInput = {
    action: q.action,
    entityType: q.entityType,
    userId: q.userId ? BigInt(q.userId) : undefined,
    createdAt: q.from || q.to ? { gte: q.from, lte: q.to } : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where, orderBy: { id: q.sortDir }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
      include: { user: { select: { fullName: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  res.json({
    data: rows.map((r) => ({
      id: Number(r.id), userName: r.user?.fullName ?? null, action: r.action, entityType: r.entityType,
      entityId: r.entityId === null ? null : Number(r.entityId), oldValue: r.oldValue, newValue: r.newValue,
      ipAddress: r.ipAddress, createdAt: r.createdAt,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  });
}));
