/** Pure dashboard and analytics rules. Calendar dates are 'YYYY-MM-DD' strings in Indian time. */
import { todayInIndia } from '../requests/requests.policy';

export const indiaDate = (d: Date) => todayInIndia(d);
export const monthOf = (date: string) => date.slice(0, 7);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface Period { from: string; to: string }
export const MAX_PERIOD_MONTHS = 60;

/** Default: the current month and the eleven months before it. */
export function defaultPeriod(today: string, months = 12): Period {
  const first = new Date(`${monthOf(today)}-01T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() - (months - 1));
  return { from: first.toISOString().slice(0, 10), to: today };
}

export function monthsIn({ from, to }: Period): string[] {
  const out: string[] = [];
  const cursor = new Date(`${monthOf(from)}-01T00:00:00Z`);
  while (cursor.toISOString().slice(0, 7) <= monthOf(to)) {
    out.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return out;
}

export const inPeriod = (date: string | null, p: Period) => date !== null && date >= p.from && date <= p.to;

/** The first and last instant of the period in India. */
export const periodStart = (p: Period) => new Date(`${p.from}T00:00:00+05:30`);
export const periodEnd = (p: Period) => new Date(`${p.to}T23:59:59.999+05:30`);

export type Stage = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

export interface RequestProgress {
  status: string;
  requiredDate: string;
  jobs: { status: string; sampleId: number }[];
  reports: { status: string; sampleId: number }[];
}

/**
 * The request status stops at "Sample received", so progress is read from its test jobs and reports.
 * Completed: a report is issued, no report or test job is unfinished, and every sample with submitted
 * results has an issued report. Drafts and cancelled requests have no stage.
 */
export function requestStage(r: RequestProgress): Stage | null {
  if (r.status === 'DRAFT' || r.status === 'CANCELLED') return null;
  if (r.status === 'REJECTED') return 'REJECTED';
  if (r.status !== 'SAMPLE_RECEIVED') return 'PENDING';
  const reports = r.reports.filter((x) => x.status !== 'CANCELLED');
  const reported = new Set(reports.filter((x) => x.status === 'ISSUED').map((x) => x.sampleId));
  const done = reports.length > 0 && reports.every((x) => x.status === 'ISSUED')
    && r.jobs.every((j) => j.status === 'CANCELLED' || (j.status === 'SUBMITTED' && reported.has(j.sampleId)));
  return done ? 'COMPLETED' : 'IN_PROGRESS';
}

/** Past the required date and not finished. */
export const isDelayed = (stage: Stage | null, requiredDate: string, today: string) =>
  (stage === 'PENDING' || stage === 'IN_PROGRESS') && requiredDate < today;

export function stageCounts(rows: { stage: Stage | null; delayed: boolean }[]) {
  const count = (s: Stage) => rows.filter((r) => r.stage === s).length;
  return {
    pending: count('PENDING'), inProgress: count('IN_PROGRESS'), completed: count('COMPLETED'),
    rejected: count('REJECTED'), delayed: rows.filter((r) => r.delayed).length,
  };
}

export function byDepartment(rows: { department: string; stage: Stage | null; delayed: boolean }[]) {
  const names = [...new Set(rows.map((r) => r.department))];
  return names
    .map((department) => {
      const mine = rows.filter((r) => r.department === department);
      return { department, total: mine.length, ...stageCounts(mine) };
    })
    .sort((a, b) => b.total - a.total || a.department.localeCompare(b.department));
}

export function countByMonth(dates: (string | null)[], months: string[]) {
  return months.map((month) => ({ month, count: dates.filter((d) => d !== null && monthOf(d) === month).length }));
}

/** Submitted results per month. "other" is every verdict except FAIL, so the two parts add up to the total. */
export function resultTrend(jobs: { submittedOn: string; verdict: string | null }[], months: string[]) {
  return months.map((month) => {
    const mine = jobs.filter((j) => monthOf(j.submittedOn) === month);
    const failed = mine.filter((j) => j.verdict === 'FAIL').length;
    return { month, failed, other: mine.length - failed, total: mine.length };
  });
}

export interface WorkJob { engineer: string; status: string; plannedEnd: string; submittedOn: string | null }

/** Open work as of today, and results submitted in the period. Overdue jobs are not counted twice. */
export function workload(jobs: WorkJob[], period: Period, today: string) {
  const names = [...new Set(jobs.map((j) => j.engineer))];
  return names
    .map((engineer) => {
      const mine = jobs.filter((j) => j.engineer === engineer);
      const open = mine.filter((j) => j.status === 'SCHEDULED' || j.status === 'IN_PROGRESS');
      const onTime = open.filter((j) => j.plannedEnd >= today);
      return {
        engineer,
        scheduled: onTime.filter((j) => j.status === 'SCHEDULED').length,
        inProgress: onTime.filter((j) => j.status === 'IN_PROGRESS').length,
        overdue: open.length - onTime.length,
        open: open.length,
        submitted: mine.filter((j) => j.status === 'SUBMITTED' && inPeriod(j.submittedOn, period)).length,
      };
    })
    .filter((w) => w.open + w.submitted > 0)
    .sort((a, b) => b.open - a.open || b.submitted - a.submitted || a.engineer.localeCompare(b.engineer));
}

/** Hours of a timer entry that fall inside [from, to]. A running timer counts up to now. */
export function overlapHours(startedAt: Date, stoppedAt: Date | null, from: Date, to: Date, now: Date) {
  const start = Math.max(startedAt.getTime(), from.getTime());
  const end = Math.min((stoppedAt ?? now).getTime(), to.getTime(), now.getTime());
  return end > start ? (end - start) / 3_600_000 : 0;
}

export interface MachineUse {
  code: string; name: string;
  jobs: { plannedStart: string; plannedEnd: string; hours: number }[];
}

/**
 * Jobs: planned dates overlap the period, or the timer ran in it. Hours: test-timer time of those jobs.
 * A job with several machines counts fully for each one.
 */
export function utilization(machines: MachineUse[], period: Period) {
  return machines
    .map((m) => {
      const used = m.jobs.filter((j) => j.hours > 0 || (j.plannedStart <= period.to && j.plannedEnd >= period.from));
      return {
        code: m.code, name: m.name, jobs: used.length,
        hours: Math.round(used.reduce((sum, j) => sum + j.hours, 0) * 10) / 10,
      };
    })
    .sort((a, b) => b.hours - a.hours || b.jobs - a.jobs || a.code.localeCompare(b.code));
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10;
export const average = (v: number[]) => (v.length ? oneDecimal(v.reduce((a, b) => a + b, 0) / v.length) : null);
export function median(v: number[]) {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return oneDecimal(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

export interface IssuedFact { submittedOn: string; sampleReceivedOn: string; issuedOn: string; requiredDate: string }

export const turnaround = (f: IssuedFact) => ({
  totalDays: daysBetween(f.submittedOn, f.issuedOn),
  labDays: daysBetween(f.sampleReceivedOn, f.issuedOn),
  onTime: f.issuedOn <= f.requiredDate,
});

/** Calendar days, for reports first issued in the period. */
export function turnaroundSummary(facts: IssuedFact[], months: string[]) {
  const rows = facts.map((f) => ({ ...turnaround(f), month: monthOf(f.issuedOn) }));
  const onTime = rows.filter((r) => r.onTime).length;
  return {
    count: rows.length,
    averageTotalDays: average(rows.map((r) => r.totalDays)),
    medianTotalDays: median(rows.map((r) => r.totalDays)),
    averageLabDays: average(rows.map((r) => r.labDays)),
    medianLabDays: median(rows.map((r) => r.labDays)),
    onTimePercent: rows.length ? Math.round((onTime / rows.length) * 100) : null,
    monthly: months.map((month) => {
      const mine = rows.filter((r) => r.month === month);
      return { month, count: mine.length, totalDays: average(mine.map((r) => r.totalDays)), labDays: average(mine.map((r) => r.labDays)) };
    }),
  };
}

export const DATASETS = ['requests', 'departments', 'jobs', 'failed', 'workload', 'utilization', 'turnaround', 'calibration'] as const;
export type Dataset = (typeof DATASETS)[number];

export interface ViewerFacts { permissions: string[] }

/** Laboratory-wide figures need the analytics permission and sight of every department's requests. */
export const canSeeLabAnalytics = (a: ViewerFacts) =>
  a.permissions.includes('analytics.view') && a.permissions.includes('requests.view_all');

const REQUEST_PERMISSIONS = ['requests.view_own', 'requests.view_department', 'requests.view_all'];

/** The request register is limited to visible requests, so anyone who sees requests may export it. */
export const canExport = (a: ViewerFacts, dataset: Dataset) =>
  dataset === 'requests'
    ? REQUEST_PERMISSIONS.some((p) => a.permissions.includes(p))
    : canSeeLabAnalytics(a);
