/**
 * Reads the records and applies the pure rules in analytics.policy.ts. Figures are calculated on request,
 * which is enough for one laboratory's volume. Soft-deleted records and records of deleted requests are left out.
 */
import { prisma } from '../../lib/prisma';
import { AuthUser } from '../../lib/context';
import { day } from '../equipment/equipment.dto';
import { visibleRequestWhere } from '../samples/samples.service';
import { todayInIndia } from '../requests/requests.policy';
import { dueStage } from '../notifications/notifications.policy';
import { loadReminderDays } from '../settings/settings.service';
import { ReminderDays } from '../settings/settings.policy';
import {
  byDepartment, countByMonth, defaultPeriod, indiaDate, isDelayed, monthsIn, overlapHours, Period, periodEnd,
  periodStart, requestStage, resultTrend, stageCounts, turnaroundSummary, utilization, workload,
} from './analytics.policy';

const ATTENTION_ROWS = 8;
const liveJob = { deletedAt: null, sample: { deletedAt: null, request: { deletedAt: null } } };

/** Submitted (not draft) requests the viewer may see, with what is needed to work out their progress. */
export async function loadRequests(actor: AuthUser, today: string) {
  const rows = await prisma.testRequest.findMany({
    where: { deletedAt: null, status: { not: 'DRAFT' }, AND: [visibleRequestWhere(actor)] },
    orderBy: { id: 'desc' },
    select: {
      id: true, requestNumber: true, projectName: true, status: true, priority: true,
      requiredDate: true, submittedAt: true,
      department: { select: { name: true } }, requester: { select: { fullName: true } },
      customer: { select: { name: true } }, product: { select: { code: true, name: true } },
      samples: {
        where: { deletedAt: null },
        select: { id: true, testJobs: { where: { deletedAt: null }, select: { status: true } } },
      },
      reports: { where: { deletedAt: null }, select: { status: true, sampleId: true, issueCount: true } },
    },
  });
  return rows.map((r) => {
    const requiredDate = day(r.requiredDate)!;
    const stage = requestStage({
      status: r.status, requiredDate,
      jobs: r.samples.flatMap((s) => s.testJobs.map((j) => ({ status: j.status, sampleId: Number(s.id) }))),
      reports: r.reports.map((x) => ({ status: x.status, sampleId: Number(x.sampleId) })),
    });
    return {
      id: Number(r.id), requestNumber: r.requestNumber, projectName: r.projectName, status: r.status,
      priority: r.priority, requiredDate, stage, delayed: isDelayed(stage, requiredDate, today),
      submittedOn: r.submittedAt ? indiaDate(r.submittedAt) : null,
      department: r.department.name, requester: r.requester.fullName, customer: r.customer?.name ?? null,
      product: `${r.product.code} - ${r.product.name}`,
      samples: r.samples.length,
      issuedReports: r.reports.filter((x) => x.issueCount > 0 && x.status !== 'CANCELLED').length,
    };
  });
}

export async function loadJobs() {
  const rows = await prisma.testJob.findMany({
    where: liveJob,
    orderBy: { id: 'desc' },
    select: {
      id: true, jobNumber: true, status: true, verdict: true, plannedStart: true, plannedEnd: true,
      startedAt: true, submittedAt: true, engineerId: true,
      engineer: { select: { fullName: true } },
      template: { select: { code: true, name: true } },
      sample: {
        select: {
          sampleCode: true,
          request: { select: { requestNumber: true, department: { select: { name: true } }, product: { select: { name: true } } } },
        },
      },
    },
  });
  // Two people with the same name must stay separate in the workload figures.
  const ids = new Map<string, Set<number>>();
  for (const j of rows) {
    const name = j.engineer.fullName;
    ids.set(name, (ids.get(name) ?? new Set<number>()).add(Number(j.engineerId)));
  }
  return rows.map((j) => ({
    id: Number(j.id), jobNumber: j.jobNumber, status: j.status, verdict: j.verdict,
    plannedStart: day(j.plannedStart)!, plannedEnd: day(j.plannedEnd)!,
    startedOn: j.startedAt ? indiaDate(j.startedAt) : null,
    submittedOn: j.status === 'SUBMITTED' && j.submittedAt ? indiaDate(j.submittedAt) : null,
    engineerId: Number(j.engineerId),
    engineer: ids.get(j.engineer.fullName)!.size > 1 ? `${j.engineer.fullName} (#${j.engineerId})` : j.engineer.fullName,
    test: `${j.template.code} - ${j.template.name}`,
    sampleCode: j.sample.sampleCode,
    requestNumber: j.sample.request.requestNumber,
    department: j.sample.request.department.name,
    product: j.sample.request.product.name,
  }));
}

export async function loadMachineUse(period: Period, now = new Date()) {
  const from = periodStart(period);
  const to = periodEnd(period);
  const machines = await prisma.equipment.findMany({
    where: { deletedAt: null },
    select: {
      equipmentCode: true, name: true, status: true,
      testJobUse: {
        where: { deletedAt: null, job: { ...liveJob, status: { not: 'CANCELLED' } } },
        select: {
          job: { select: { plannedStart: true, plannedEnd: true, timeEntries: { select: { startedAt: true, stoppedAt: true } } } },
        },
      },
    },
  });
  const use = machines.map((m) => ({
    code: m.equipmentCode, name: m.name, retired: m.status === 'RETIRED',
    jobs: m.testJobUse.map(({ job }) => ({
      plannedStart: day(job.plannedStart)!, plannedEnd: day(job.plannedEnd)!,
      hours: job.timeEntries.reduce((sum, t) => sum + overlapHours(t.startedAt, t.stoppedAt, from, to, now), 0),
    })),
  }));
  // A retired machine is listed only if it was used in the period.
  const result = utilization(use, period);
  const retired = new Set(use.filter((m) => m.retired).map((m) => m.code));
  return result.filter((m) => !retired.has(m.code) || m.jobs > 0);
}

/** The first issue of each report. Cancelled and deleted reports are left out. */
export async function loadTurnaround(period: Period) {
  const issues = await prisma.reportIssue.findMany({
    where: {
      issueNo: 1, issuedAt: { gte: periodStart(period), lte: periodEnd(period) },
      report: { deletedAt: null, status: { not: 'CANCELLED' }, request: { deletedAt: null } },
    },
    orderBy: { issuedAt: 'asc' },
    select: {
      issuedAt: true,
      report: {
        select: {
          reportNumber: true,
          sample: { select: { sampleCode: true, receivedAt: true } },
          request: {
            select: {
              requestNumber: true, submittedAt: true, requiredDate: true,
              department: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  return issues.map(({ issuedAt, report }) => {
    const sampleReceivedOn = indiaDate(report.sample.receivedAt);
    return {
      reportNumber: report.reportNumber, requestNumber: report.request.requestNumber,
      sampleCode: report.sample.sampleCode, department: report.request.department.name,
      submittedOn: report.request.submittedAt ? indiaDate(report.request.submittedAt) : sampleReceivedOn,
      sampleReceivedOn, issuedOn: indiaDate(issuedAt), requiredDate: day(report.request.requiredDate)!,
    };
  });
}

/** Calibration and maintenance items that are overdue or due within the reminder window. */
export async function loadEquipmentDue(today: string, periods: ReminderDays) {
  const machines = await prisma.equipment.findMany({
    where: { deletedAt: null, status: { not: 'RETIRED' } },
    select: {
      id: true, equipmentCode: true, name: true, location: true, calibrationRequired: true,
      lastCalibrationDate: true, calibrationDueDate: true, maintenanceDueDate: true,
    },
  });
  return machines.flatMap((m) => {
    const checks = [
      { kind: 'CALIBRATION' as const, due: m.calibrationRequired ? day(m.calibrationDueDate) : null, days: periods.calibrationDueDays },
      { kind: 'MAINTENANCE' as const, due: day(m.maintenanceDueDate), days: periods.maintenanceDueDays },
    ];
    return checks.flatMap(({ kind, due, days }) => {
      const stage = due ? dueStage(due, today, days) : null;
      return stage
        ? [{ id: Number(m.id), code: m.equipmentCode, name: m.name, kind, due: due!, stage }]
        : [];
    });
  }).sort((a, b) => a.due.localeCompare(b.due));
}

/** The home page. Each part is present only if the viewer's permissions allow it. */
export async function dashboard(actor: AuthUser, today = todayInIndia()) {
  const can = (p: string) => actor.permissions.includes(p);
  const months = monthsIn(defaultPeriod(today, 6));
  const out: Record<string, unknown> = { asOf: today };

  if (['requests.view_own', 'requests.view_department', 'requests.view_all'].some(can)) {
    const requests = await loadRequests(actor, today);
    out.requests = {
      ...stageCounts(requests),
      awaitingApproval: requests.filter((r) => r.status === 'PENDING_APPROVAL').length,
      awaitingSample: requests.filter((r) => r.status === 'SUBMITTED_TO_LAB').length,
      monthly: countByMonth(requests.map((r) => r.submittedOn), months),
      departments: can('requests.view_all') ? byDepartment(requests) : [],
      attention: requests.filter((r) => r.delayed)
        .sort((a, b) => a.requiredDate.localeCompare(b.requiredDate))
        .slice(0, ATTENTION_ROWS)
        .map((r) => ({
          id: r.id, requestNumber: r.requestNumber, projectName: r.projectName,
          department: r.department, requiredDate: r.requiredDate,
        })),
    };
  }

  if (can('jobs.view')) {
    const jobs = await loadJobs();
    const open = jobs.filter((j) => j.status === 'SCHEDULED' || j.status === 'IN_PROGRESS');
    const thisMonth = today.slice(0, 7);
    const submitted = jobs.filter((j) => j.submittedOn !== null);
    out.jobs = {
      scheduled: open.filter((j) => j.status === 'SCHEDULED').length,
      inProgress: open.filter((j) => j.status === 'IN_PROGRESS').length,
      overdue: open.filter((j) => j.plannedEnd < today).length,
      mine: can('results.enter') ? open.filter((j) => j.engineerId === actor.id).length : null,
      submittedThisMonth: submitted.filter((j) => j.submittedOn!.startsWith(thisMonth)).length,
      failedThisMonth: submitted.filter((j) => j.submittedOn!.startsWith(thisMonth) && j.verdict === 'FAIL').length,
      trend: resultTrend(submitted.map((j) => ({ submittedOn: j.submittedOn!, verdict: j.verdict })), months),
    };
  }

  if (can('reports.view')) {
    const where = (status: string, extra = {}) => ({ deletedAt: null, status, request: { deletedAt: null }, ...extra });
    const [awaitingApproval, awaitingIssue] = await Promise.all([
      prisma.report.count({ where: where('UNDER_REVIEW') }),
      prisma.report.count({ where: where('APPROVED') }),
    ]);
    out.reports = { awaitingApproval, awaitingIssue };
  }

  if (can('reports.view_issued')) {
    out.issuedReports = await prisma.report.count({
      where: {
        deletedAt: null, issueCount: { gt: 0 }, status: { not: 'CANCELLED' },
        request: { deletedAt: null, AND: [visibleRequestWhere(actor)] },
      },
    });
  }

  if (can('equipment.view')) {
    const periods = await loadReminderDays();
    const due = await loadEquipmentDue(today, periods);
    const count = (kind: string, stage: string) => due.filter((d) => d.kind === kind && d.stage === stage).length;
    out.equipment = {
      calibrationOverdue: count('CALIBRATION', 'OVERDUE'), calibrationDue: count('CALIBRATION', 'DUE'),
      maintenanceOverdue: count('MAINTENANCE', 'OVERDUE'), maintenanceDue: count('MAINTENANCE', 'DUE'),
      calibrationDueDays: periods.calibrationDueDays, maintenanceDueDays: periods.maintenanceDueDays,
      items: due.slice(0, ATTENTION_ROWS),
    };
  }
  return out;
}

export async function analytics(actor: AuthUser, period: Period, today = todayInIndia()) {
  const months = monthsIn(period);
  const [requests, jobs, machines, issued] = await Promise.all([
    loadRequests(actor, today), loadJobs(), loadMachineUse(period), loadTurnaround(period),
  ]);
  const submittedInPeriod = requests.filter((r) => r.submittedOn !== null && r.submittedOn >= period.from && r.submittedOn <= period.to);
  const results = jobs.filter((j) => j.submittedOn !== null && j.submittedOn >= period.from && j.submittedOn <= period.to);
  const failedByTest = new Map<string, number>();
  for (const j of results) if (j.verdict === 'FAIL') failedByTest.set(j.test, (failedByTest.get(j.test) ?? 0) + 1);
  return {
    period,
    departments: byDepartment(submittedInPeriod),
    trend: resultTrend(results.map((j) => ({ submittedOn: j.submittedOn!, verdict: j.verdict })), months),
    failedByTest: [...failedByTest].map(([test, failed]) => ({ test, failed }))
      .sort((a, b) => b.failed - a.failed || a.test.localeCompare(b.test)).slice(0, 10),
    workload: workload(jobs, period, today),
    equipment: machines,
    turnaround: turnaroundSummary(issued, months),
  };
}
