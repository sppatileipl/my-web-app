/** Pure test job rules. Dates are 'YYYY-MM-DD' strings in Indian time. */
import { Evaluation, Verdict } from '../testmaster/evaluation';

export const JOB_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'SUBMITTED', 'CANCELLED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const OPEN_JOB_STATUSES = ['SCHEDULED', 'IN_PROGRESS'];
export const LOG_CONDITIONS = ['OK', 'NOT_OK', 'INFO'] as const;
export const MAX_JOB_EQUIPMENT = 10;
export const MAX_JOB_DAYS = 365;
export const MAX_JOB_FILES = 30;
/** A sample can be tested only while the laboratory holds it and nothing is stopping work on it. */
export const TESTABLE_SAMPLE_STATUSES = ['RECEIVED', 'IN_STORAGE'];

export const formatJobNumber = (year: number, n: number) => `TJ-${year}-${String(n).padStart(4, '0')}`;

export interface JobFacts { status: string; engineerId: number; timerRunning: boolean }
export interface Actor { id: number; permissions: string[] }

export function jobActions(job: JobFacts, actor: Actor) {
  const assign = actor.permissions.includes('jobs.assign');
  // The assigned engineer works on the job; a person who assigns jobs may step in.
  const perform = actor.permissions.includes('results.enter') && (assign || job.engineerId === actor.id);
  const open = OPEN_JOB_STATUSES.includes(job.status);
  const working = job.status === 'IN_PROGRESS';
  return {
    edit: assign && open && !job.timerRunning,
    cancel: assign && open && !job.timerRunning,
    remove: assign && (job.status === 'SCHEDULED' || job.status === 'CANCELLED'),
    reopen: assign && job.status === 'SUBMITTED',
    startTimer: perform && open && !job.timerRunning,
    stopTimer: perform && working && job.timerRunning,
    enterResults: perform && working,
    submit: perform && working && !job.timerRunning,
    attach: perform && open,
  };
}

/**
 * The calculated verdict, made more careful when something outside the readings is wrong:
 * a failed check point, or a calibration that ran out while the test was running.
 */
export function jobVerdict(calculated: Verdict | null, notOkLogs: number, calibrationLapsed: boolean): Verdict | null {
  if ((calculated === 'PASS' || calculated === 'NA') && (notOkLogs > 0 || calibrationLapsed)) return 'OBSERVATION';
  return calculated;
}

export function submitBlockers(
  evaluation: Pick<Evaluation, 'complete' | 'missing' | 'problems'>, verdict: Verdict | null, remarks: string | null,
): string[] {
  const out: string[] = [];
  if (evaluation.problems.length) out.push(`${evaluation.problems.length} value(s) are invalid`);
  if (!evaluation.complete) out.push(`Required results are missing (${evaluation.missing.length})`);
  else if (!verdict) out.push('There is no verdict');
  if ((verdict === 'FAIL' || verdict === 'OBSERVATION') && !remarks?.trim()) {
    out.push('Add remarks that explain the FAIL or OBSERVATION result');
  }
  return out;
}

/** Machines whose calibration ended before the day the timer was stopped. */
export const lapsedOn = <T extends { calibrationRequired: boolean; calibrationDueDate: string | null }>(items: T[], day: string) =>
  items.filter((e) => e.calibrationRequired && (!e.calibrationDueDate || e.calibrationDueDate < day));

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export const totalSeconds = (entries: { startedAt: Date; stoppedAt: Date | null }[], now: Date) =>
  entries.reduce((sum, e) => sum + Math.max(0, Math.floor(((e.stoppedAt ?? now).getTime() - e.startedAt.getTime()) / 1000)), 0);

export const resultFileCategory = (mime: string) =>
  mime.startsWith('image/') ? 'PHOTO' : /csv|excel|spreadsheet/.test(mime) ? 'RAW_DATA' : 'DOCUMENT';
