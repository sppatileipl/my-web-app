import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { RETIRED_ROLES, SUPER_ADMIN } from '../../config/permissions';
import { writeAudit } from '../audit/audit.service';

const permissionsBody = z.object({ permissions: z.array(z.string().max(60)).max(200) }).strict();
export const roleRoutes = Router();

/** Role names are also needed by user managers to fill the role dropdown. */
roleRoutes.get('/', asyncHandler(async (req, res) => {
  const granted = req.user!.permissions;
  if (!['roles.view', 'users.view'].some((p) => granted.includes(p))) throw forbidden();
  const roles = await prisma.role.findMany({
    where: { code: { notIn: RETIRED_ROLES } },
    orderBy: { id: 'asc' }, include: { permissions: { include: { permission: true } } },
  });
  res.json({
    data: roles.map((r) => ({
      id: Number(r.id), code: r.code, name: r.name, description: r.description,
      permissions: granted.includes('roles.view') ? r.permissions.map((p) => p.permission.code) : [],
    })),
  });
}));

roleRoutes.get('/permissions', requirePermission('roles.view'), asyncHandler(async (_req, res) => {
  const rows = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] });
  res.json({ data: rows.map((p) => ({ code: p.code, module: p.module, description: p.description })) });
}));

roleRoutes.put('/:id/permissions', requirePermission('roles.manage'), asyncHandler(async (req, res) => {
  const { id } = parse(idParam, req.params);
  const codes = [...new Set(parse(permissionsBody, req.body).permissions)];
  const actor = req.user!;

  await prisma.$transaction(async (db) => {
    const role = await db.role.findUnique({ where: { id: BigInt(id) }, include: { permissions: { include: { permission: true } } } });
    if (!role) throw notFound('Role');
    if (role.code === SUPER_ADMIN) throw conflict('Super Admin permissions cannot be changed');
    const before = role.permissions.map((p) => p.permission.code).sort();
    if (actor.roleCode !== SUPER_ADMIN) {
      if (role.code === actor.roleCode) throw forbidden('You cannot change your own role');
      // Neither add nor remove a permission you do not hold yourself.
      const changed = [...codes.filter((c) => !before.includes(c)), ...before.filter((c) => !codes.includes(c))];
      if (changed.some((c) => !actor.permissions.includes(c))) throw forbidden('You can only change permissions that you hold');
    }
    const perms = await db.permission.findMany({ where: { code: { in: codes } } });
    if (perms.length !== codes.length) throw badRequest('Unknown permission in list');
    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    await db.rolePermission.createMany({ data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })) });
    await writeAudit(db, requestMeta(req), {
      userId: actor.id, action: 'UPDATE_PERMISSIONS', entityType: 'role', entityId: id,
      oldValue: { permissions: before }, newValue: { permissions: [...codes].sort() },
    });
  });
  res.status(204).end();
}));
