/** Every signed-in user reads only their own notifications, so no permission is needed. */
import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { asyncHandler, parse } from '../../lib/http';
import * as service from './notifications.service';
import { notificationListQuery, notificationParams } from './notifications.validation';

export const notificationRoutes = Router();

notificationRoutes.get('/', asyncHandler(async (req, res) => {
  res.json(await service.list(prisma, req.user!.id, parse(notificationListQuery, req.query)));
}));
notificationRoutes.get('/unread-count', asyncHandler(async (req, res) => {
  res.json({ data: { unread: await service.unreadCount(prisma, req.user!.id) } });
}));
notificationRoutes.post('/read-all', asyncHandler(async (req, res) => {
  await service.markAllRead(prisma, req.user!.id);
  res.status(204).end();
}));
notificationRoutes.post('/:id/read', asyncHandler(async (req, res) => {
  await service.markRead(prisma, req.user!.id, parse(notificationParams, req.params).id);
  res.status(204).end();
}));
