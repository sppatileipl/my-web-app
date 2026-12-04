import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { asyncHandler, parse } from '../../lib/http';
import { badRequest } from '../../lib/errors';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { toCsv, toXlsx, Table } from '../analytics/table-export';
import { todayInIndia } from '../requests/requests.policy';
import { auditCell, auditWhere, indiaDateTime } from './audit.policy';
import { writeAudit } from './audit.service';
import { auditExportQuery, auditListQuery } from './audit.validation';

const MAX_EXPORT_ROWS = 5000;
const withUser = { user: { select: { fullName: true, email: true } } } as const;

/** Read-only by design: there are no create, update or delete routes. */
export const auditRoutes = Router();
auditRoutes.use(requirePermission('audit.view'));

auditRoutes.get('/', asyncHandler(async (req, res) => {
  const q = parse(auditListQuery, req.query);
  const where = auditWhere(q);
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where, orderBy: { id: q.sortDir }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: withUser,
    }),
    prisma.auditLog.count({ where }),
  ]);
  res.json({
    data: rows.map((r) => ({
      id: Number(r.id), userName: r.user?.fullName ?? null, userEmail: r.user?.email ?? null,
      action: r.action, entityType: r.entityType,
      entityId: r.entityId === null ? null : Number(r.entityId), oldValue: r.oldValue, newValue: r.newValue,
      ipAddress: r.ipAddress, userAgent: r.userAgent, createdAt: r.createdAt,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  });
}));

/** The values that can be chosen in the filters: only those that occur in the trail. */
auditRoutes.get('/options', asyncHandler(async (_req, res) => {
  const [actions, entityTypes, users] = await Promise.all([
    prisma.auditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } }),
    prisma.auditLog.findMany({ distinct: ['entityType'], select: { entityType: true }, orderBy: { entityType: 'asc' } }),
    prisma.user.findMany({ where: { auditLogs: { some: {} } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }),
  ]);
  res.json({
    data: {
      actions: actions.map((a) => a.action),
      entityTypes: entityTypes.map((e) => e.entityType),
      users: users.map((u) => ({ id: Number(u.id), name: u.fullName })),
    },
  });
}));

auditRoutes.get('/export', asyncHandler(async (req, res) => {
  const q = parse(auditExportQuery, req.query);
  const where = auditWhere(q);
  const total = await prisma.auditLog.count({ where });
  if (total > MAX_EXPORT_ROWS) {
    throw badRequest(`This export has ${total} entries; the limit is ${MAX_EXPORT_ROWS}. Narrow the filters.`);
  }
  const rows = await prisma.auditLog.findMany({ where, orderBy: { id: 'asc' }, include: withUser });
  const today = todayInIndia();
  const text = (header: string) => ({ header, type: 'text' as const });
  const table: Table = {
    title: 'Audit trail', subtitle: `Generated on ${today}`,
    columns: [{ header: 'Entry No.', type: 'number' }, text('Date and time'), text('User'), text('Email'),
      text('Action'), text('Record type'), { header: 'Record ID', type: 'number' }, text('Old value'),
      text('New value'), text('IP address'), text('Browser')],
    rows: rows.map((r) => [Number(r.id), indiaDateTime(r.createdAt), r.user?.fullName ?? null, r.user?.email ?? null,
      r.action, r.entityType, r.entityId === null ? null : Number(r.entityId), auditCell(r.oldValue),
      auditCell(r.newValue), r.ipAddress, r.userAgent]),
  };
  const data = q.format === 'csv' ? toCsv(table) : toXlsx(table);
  await writeAudit(prisma, requestMeta(req), {
    userId: req.user!.id, action: 'EXPORT', entityType: 'audit_log',
    newValue: { format: q.format, rows: rows.length, from: q.from, to: q.to, action: q.action, recordType: q.entityType, userId: q.userId },
  });
  res.setHeader('Content-Type', q.format === 'csv'
    ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="testlab-audit-${today}.${q.format}"`);
  res.send(data);
}));
