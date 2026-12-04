import { z } from 'zod';
import { Db } from '../../lib/prisma';
import { notFound } from '../../lib/errors';
import { notificationListQuery } from './notifications.validation';

export async function list(db: Db, userId: number, q: z.output<typeof notificationListQuery>) {
  const where = { userId: BigInt(userId), ...(q.unread === 'true' ? { readAt: null } : {}) };
  const [rows, total] = await Promise.all([
    db.notification.findMany({ where, orderBy: { id: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    db.notification.count({ where }),
  ]);
  return {
    data: rows.map((n) => ({
      id: Number(n.id), type: n.type, params: n.params, link: n.link, readAt: n.readAt, createdAt: n.createdAt,
    })),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}

export const unreadCount = (db: Db, userId: number) =>
  db.notification.count({ where: { userId: BigInt(userId), readAt: null } });

/** The user id is part of the condition, so another person's notification is "not found". */
export async function markRead(db: Db, userId: number, id: number) {
  const mine = { id: BigInt(id), userId: BigInt(userId) };
  if (!(await db.notification.count({ where: mine }))) throw notFound('Notification');
  await db.notification.updateMany({ where: { ...mine, readAt: null }, data: { readAt: new Date() } });
}

export async function markAllRead(db: Db, userId: number) {
  await db.notification.updateMany({ where: { userId: BigInt(userId), readAt: null }, data: { readAt: new Date() } });
}
