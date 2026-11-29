import { Db } from '../../lib/prisma';
import { RequestMeta } from '../../lib/context';
import { redact } from './redact';

export interface AuditEntry {
  userId: number | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  oldValue?: unknown;
  newValue?: unknown;
}

/** Pass the transaction client so the change and its audit row commit together. */
export async function writeAudit(db: Db, meta: RequestMeta, e: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: e.userId === null ? null : BigInt(e.userId),
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId == null ? null : BigInt(e.entityId),
      oldValue: e.oldValue === undefined ? undefined : redact(e.oldValue),
      newValue: e.newValue === undefined ? undefined : redact(e.newValue),
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    },
  });
}
