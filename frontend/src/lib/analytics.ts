export interface StageCounts { pending: number; inProgress: number; completed: number; rejected: number; delayed: number }
export interface DepartmentRow extends StageCounts { department: string; total: number }
export interface TrendRow { month: string; failed: number; other: number; total: number }

export interface Dashboard {
  asOf: string;
  requests?: StageCounts & {
    awaitingApproval: number; awaitingSample: number;
    monthly: { month: string; count: number }[];
    departments: DepartmentRow[];
    attention: { id: number; requestNumber: string; projectName: string; department: string; requiredDate: string }[];
  };
  jobs?: {
    scheduled: number; inProgress: number; overdue: number; mine: number | null;
    submittedThisMonth: number; failedThisMonth: number; trend: TrendRow[];
  };
  reports?: { awaitingApproval: number; awaitingIssue: number };
  issuedReports?: number;
  equipment?: {
    calibrationOverdue: number; calibrationDue: number; maintenanceOverdue: number; maintenanceDue: number;
    calibrationDueDays: number; maintenanceDueDays: number;
    items: { id: number; code: string; name: string; kind: 'CALIBRATION' | 'MAINTENANCE'; due: string; stage: 'DUE' | 'OVERDUE' }[];
  };
}

export interface Analytics {
  period: { from: string; to: string };
  departments: DepartmentRow[];
  trend: TrendRow[];
  failedByTest: { test: string; failed: number }[];
  workload: { engineer: string; scheduled: number; inProgress: number; overdue: number; open: number; submitted: number }[];
  equipment: { code: string; name: string; jobs: number; hours: number }[];
  turnaround: {
    count: number; averageTotalDays: number | null; medianTotalDays: number | null;
    averageLabDays: number | null; medianLabDays: number | null; onTimePercent: number | null;
    monthly: { month: string; count: number; totalDays: number | null; labDays: number | null }[];
  };
}

/** Chart colours, checked for colour-blind separation. Red is used only for failed and overdue. */
export const COLORS = { blue: '#2a78d6', aqua: '#1baf7a', red: '#d03b3b' };

/** '2026-03' shown as "Mar 26" in the chosen language. */
export const monthLabel = (month: string, lang: 'en' | 'mr') =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(lang === 'mr' ? 'mr-IN' : 'en-IN', {
    month: 'short', year: '2-digit', timeZone: 'UTC',
  });
