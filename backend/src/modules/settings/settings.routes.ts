import { Router } from 'express';
import { asyncHandler, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { listSettings, updateSettings } from './settings.service';
import { settingsUpdateSchema } from './settings.validation';

export const settingsRoutes = Router();

settingsRoutes.get('/', requirePermission('settings.manage'), asyncHandler(async (_req, res) => {
  res.json({ data: await listSettings() });
}));
settingsRoutes.patch('/', requirePermission('settings.manage'), asyncHandler(async (req, res) => {
  const { values } = parse(settingsUpdateSchema, req.body);
  await updateSettings(req.user!, values as Record<string, string | number | null>, requestMeta(req));
  res.status(204).end();
}));
