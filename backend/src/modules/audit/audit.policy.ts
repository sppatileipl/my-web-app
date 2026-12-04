/** Pure rules for reading the audit trail. */
export interface AuditFilter {
  action?: string; entityType?: string; entityId?: number; userId?: number; from?: string; to?: string;
}

/** Calendar days in India: the end date includes the whole day. */
export function auditDateRange(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return {
    gte: from ? new Date(`${from}T00:00:00+05:30`) : undefined,
    lte: to ? new Date(`${to}T23:59:59.999+05:30`) : undefined,
  };
}

export function auditWhere(f: AuditFilter) {
  return {
    action: f.action || undefined,
    entityType: f.entityType || undefined,
    entityId: f.entityId ? BigInt(f.entityId) : undefined,
    userId: f.userId ? BigInt(f.userId) : undefined,
    createdAt: auditDateRange(f.from, f.to),
  };
}

/** A value in one export cell. Long values are cut and marked, so that nobody takes them as complete. */
export function auditCell(value: unknown, max = 8000): string {
  if (value === null || value === undefined) return '';
  const text = JSON.stringify(value);
  return text.length <= max ? text : `${text.slice(0, max)} [cut: see the audit trail screen]`;
}

export const indiaDateTime = (d: Date) =>
  `${new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 19).replace('T', ' ')} IST`;
