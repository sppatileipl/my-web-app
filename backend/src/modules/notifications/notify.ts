/** Creating notifications. Pass the transaction client, so that a notice exists only if the change was saved. */
import { Db } from '../../lib/prisma';
import { chooseRecipients, NotificationType } from './notifications.policy';

export interface Notice { type: NotificationType; params: Record<string, string | number>; link: string; dedupeKey?: string }

const active = { status: 'ACTIVE', deletedAt: null };

/** Active users holding any of the permissions. */
export async function holders(db: Db, permissions: string[], exclude: number[] = []) {
  const users = await db.user.findMany({
    where: { ...active, role: { permissions: { some: { permission: { code: { in: permissions } } } } } },
    select: { id: true, role: { select: { code: true } } },
  });
  return chooseRecipients(users.map((u) => ({ id: Number(u.id), roleCode: u.role.code })), exclude);
}

/** Named people who are still active. */
export async function activeUsers(db: Db, ids: number[], exclude: number[] = []) {
  const wanted = [...new Set(ids)].filter((id) => !exclude.includes(id));
  if (!wanted.length) return [];
  const users = await db.user.findMany({
    where: { ...active, id: { in: wanted.map((x) => BigInt(x)) } }, select: { id: true },
  });
  return users.map((u) => Number(u.id));
}

export async function notify(db: Db, userIds: number[], notice: Notice) {
  if (!userIds.length) return 0;
  const result = await db.notification.createMany({
    data: [...new Set(userIds)].map((id) => ({
      userId: BigInt(id), type: notice.type, params: notice.params, link: notice.link,
      dedupeKey: notice.dedupeKey ?? null,
    })),
    skipDuplicates: true,
  });
  return result.count;
}
