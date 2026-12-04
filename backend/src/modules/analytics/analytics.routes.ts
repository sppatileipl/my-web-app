import { Router } from 'express';
import { asyncHandler, parse } from '../../lib/http';
import { forbidden } from '../../lib/errors';
import { requestMeta } from '../../lib/context';
import { canSeeLabAnalytics } from './analytics.policy';
import * as service from './analytics.service';
import { exportDataset } from './export.service';
import { exportParams, exportQuery, periodQuery } from './analytics.validation';

/** Every signed-in user has a dashboard; its parts follow the user's permissions. */
export const dashboardRoutes = Router();
dashboardRoutes.get('/', asyncHandler(async (req, res) => {
  res.json({ data: await service.dashboard(req.user!) });
}));

export const analyticsRoutes = Router();
analyticsRoutes.get('/', asyncHandler(async (req, res) => {
  if (!canSeeLabAnalytics(req.user!)) throw forbidden();
  res.json({ data: await service.analytics(req.user!, parse(periodQuery, req.query)) });
}));
analyticsRoutes.get('/export/:dataset', asyncHandler(async (req, res) => {
  const { dataset } = parse(exportParams, req.params);
  const { format, period } = parse(exportQuery, req.query);
  const file = await exportDataset(req.user!, requestMeta(req), dataset, format, period);
  res.setHeader('Content-Type', file.type);
  res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
  res.send(file.data);
}));
