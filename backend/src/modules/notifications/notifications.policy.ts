/** Pure notification rules. Dates are 'YYYY-MM-DD' strings in Indian time. */
export const NOTIFICATION_TYPES = [
  'REQUEST_APPROVAL_PENDING', 'REQUEST_NEW_FOR_LAB', 'REQUEST_APPROVED', 'REQUEST_REJECTED', 'REQUEST_SENT_BACK',
  'TEST_ASSIGNED', 'TEST_UNASSIGNED', 'TEST_CANCELLED', 'TEST_REOPENED', 'RESULT_SUBMITTED', 'TEST_FAILED', 'TEST_DUE', 'TEST_OVERDUE',
  'REPORT_REVIEW_PENDING', 'REPORT_APPROVAL_PENDING', 'REPORT_ISSUE_PENDING', 'REPORT_RETURNED', 'REPORT_ISSUED',
  'REPORT_REVISING', 'REPORT_WITHDRAWN', 'CALIBRATION_DUE', 'CALIBRATION_OVERDUE', 'MAINTENANCE_DUE',
  'MAINTENANCE_OVERDUE',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** How many days ahead a reminder starts. */
export const TEST_DUE_DAYS = 1;
export const CALIBRATION_DUE_DAYS = 30;
export const MAINTENANCE_DUE_DAYS = 7;

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Overdue after the due date has passed; due from `warnDays` before it. Otherwise nothing yet. */
export function dueStage(due: string, today: string, warnDays: number): 'DUE' | 'OVERDUE' | null {
  if (due < today) return 'OVERDUE';
  return due <= addDays(today, warnDays) ? 'DUE' : null;
}

/** A new due date gives a new key, so a rescheduled item reminds again. */
export const reminderKey = (type: NotificationType, entityId: number | bigint, due: string) => `${type}:${entityId}:${due}`;

export interface Candidate { id: number; roleCode: string }

/**
 * Notices meant for "whoever holds this permission" skip Super Admin, who would otherwise get all of them,
 * unless nobody else could act. The person who did the action, and anyone excluded, gets nothing.
 */
export function chooseRecipients(candidates: Candidate[], exclude: number[]): number[] {
  const open = candidates.filter((c) => !exclude.includes(c.id));
  const others = open.filter((c) => c.roleCode !== 'SUPER_ADMIN');
  return (others.length ? others : open).map((c) => c.id);
}
