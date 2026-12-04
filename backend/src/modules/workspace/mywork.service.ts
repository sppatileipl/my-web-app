/** What is waiting for the signed-in person, according to their permissions. */
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AuthUser } from '../../lib/context';
import { loadEquipmentDue } from '../analytics/analytics.service';
import { loadReminderDays } from '../settings/settings.service';
import { visibleRequestWhere } from '../samples/samples.service';
import { todayInIndia } from '../requests/requests.policy';
import { dutyConflict } from '../reports/reports.policy';
import { OPEN_JOB_STATUSES, TESTABLE_SAMPLE_STATUSES } from '../testjobs/jobs.policy';
import * as policy from './workspace.policy';

export interface WorkItem { id: number; ref: string; title: string; due: string | null; overdue: boolean; to: string }
interface Found { items: WorkItem[]; count: number; atLeast?: boolean }

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const take = policy.WORK_LIMIT;

async function requests(where: Prisma.TestRequestWhereInput, today: string): Promise<Found> {
  const full = { AND: [{ deletedAt: null }, where] };
  const [rows, count] = await Promise.all([
    prisma.testRequest.findMany({
      where: full, orderBy: [{ requiredDate: 'asc' }, { id: 'asc' }], take,
      select: { id: true, requestNumber: true, projectName: true, requiredDate: true },
    }),
    prisma.testRequest.count({ where: full }),
  ]);
  return {
    count,
    items: rows.map((r) => ({
      id: Number(r.id), ref: r.requestNumber, title: r.projectName, due: day(r.requiredDate),
      overdue: day(r.requiredDate)! < today, to: `/requests/${r.id}`,
    })),
  };
}

/** Test jobs, oldest planned end first. A finished test is never shown as overdue. */
async function jobs(where: Prisma.TestJobWhereInput, today: string, open: boolean): Promise<Found> {
  const full: Prisma.TestJobWhereInput = { AND: [{ deletedAt: null }, where] };
  const [rows, count] = await Promise.all([
    prisma.testJob.findMany({
      where: full, orderBy: [{ plannedEnd: 'asc' }, { id: 'asc' }], take,
      select: {
        id: true, jobNumber: true, plannedEnd: true,
        template: { select: { name: true } }, sample: { select: { sampleCode: true } },
      },
    }),
    prisma.testJob.count({ where: full }),
  ]);
  return {
    count,
    items: rows.map((r) => ({
      id: Number(r.id), ref: r.jobNumber, title: `${r.template.name} · ${r.sample.sampleCode}`,
      due: open ? day(r.plannedEnd) : null, overdue: open && day(r.plannedEnd)! < today, to: `/test-jobs/${r.id}`,
    })),
  };
}

const reportSelect = { id: true, reportNumber: true, title: true } satisfies Prisma.ReportSelect;
const reportItem = (r: { id: bigint; reportNumber: string; title: string }): WorkItem =>
  ({ id: Number(r.id), ref: r.reportNumber, title: r.title, due: null, overdue: false, to: `/reports/${r.id}` });

async function reports(where: Prisma.ReportWhereInput): Promise<Found> {
  const full: Prisma.ReportWhereInput = { AND: [{ deletedAt: null, request: { is: { deletedAt: null } } }, where] };
  const [rows, count] = await Promise.all([
    prisma.report.findMany({ where: full, select: reportSelect, orderBy: { id: 'asc' }, take }),
    prisma.report.count({ where: full }),
  ]);
  return { count, items: rows.map(reportItem) };
}

/** Reports under review that this person may approve, leaving out their own work. */
async function toApprove(actor: AuthUser): Promise<Found> {
  const rows = await prisma.report.findMany({
    where: {
      deletedAt: null, request: { is: { deletedAt: null } }, status: 'UNDER_REVIEW',
    },
    select: {
      ...reportSelect, status: true, engineerId: true, createdBy: true, submittedBy: true,
      currentVersion: true,
      jobs: { where: { deletedAt: null }, select: { job: { select: { engineerId: true } } } },
      revisions: { select: { uploadedBy: true } },
    },
    orderBy: { submittedAt: 'asc' }, take: policy.SIGNING_SCAN_LIMIT + 1,
  });
  const mine = rows.slice(0, policy.SIGNING_SCAN_LIMIT).filter((r) => dutyConflict({
    status: r.status, engineerId: Number(r.engineerId), createdBy: Number(r.createdBy),
    currentVersion: r.currentVersion, everSubmitted: true,
    preparerIds: [
      ...(r.submittedBy === null ? [] : [Number(r.submittedBy)]),
      ...r.jobs.map((l) => Number(l.job.engineerId)),
      ...r.revisions.map((v) => Number(v.uploadedBy)),
    ],
  }, actor.id) === null);
  return { count: mine.length, atLeast: rows.length > policy.SIGNING_SCAN_LIMIT, items: mine.slice(0, take).map(reportItem) };
}

async function samplesToSchedule(actor: AuthUser): Promise<Found> {
  const where: Prisma.SampleWhereInput = {
    deletedAt: null, status: { in: TESTABLE_SAMPLE_STATUSES },
    request: { is: { deletedAt: null, AND: [visibleRequestWhere(actor)] } },
    testJobs: { none: { deletedAt: null, status: { not: 'CANCELLED' } } },
  };
  const [rows, count] = await Promise.all([
    prisma.sample.findMany({
      where, orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }], take,
      select: { id: true, sampleCode: true, description: true },
    }),
    prisma.sample.count({ where }),
  ]);
  return {
    count,
    items: rows.map((r) => ({
      id: Number(r.id), ref: r.sampleCode, title: r.description, due: null, overdue: false, to: `/samples/${r.id}`,
    })),
  };
}

async function equipmentDue(kind: 'CALIBRATION' | 'MAINTENANCE', today: string): Promise<Found> {
  const due = (await loadEquipmentDue(today, await loadReminderDays())).filter((d) => d.kind === kind);
  return {
    count: due.length,
    items: due.slice(0, take).map((d) => ({
      id: d.id, ref: d.code, title: d.name, due: d.due, overdue: d.stage === 'OVERDUE', to: `/equipment/${d.id}`,
    })),
  };
}

function load(key: policy.WorkKey, actor: AuthUser, today: string): Promise<Found> {
  const me = BigInt(actor.id);
  const inDepartment = (id: number | null) => (id === null ? {} : { departmentId: BigInt(id) });
  const mineToChange = (status: string) =>
    requests({ requesterId: me, status, ...inDepartment(policy.ownRequestDepartment(actor)) }, today);
  const ownReport: Prisma.ReportWhereInput = { OR: [{ engineerId: me }, { createdBy: me }] };

  switch (key) {
    case 'requestsToApprove':
      return requests({
        AND: [visibleRequestWhere(actor)],
        status: 'PENDING_APPROVAL', requesterId: { not: me }, ...inDepartment(policy.approvalDepartment(actor)),
      }, today);
    case 'requestsSentBack': return mineToChange('SENT_BACK');
    case 'requestDrafts': return mineToChange('DRAFT');
    case 'samplesToReceive': return requests({ status: 'SUBMITTED_TO_LAB', AND: [visibleRequestWhere(actor)] }, today);
    case 'samplesToSchedule': return samplesToSchedule(actor);
    case 'myJobs': return jobs({ engineerId: me, status: { in: OPEN_JOB_STATUSES } }, today, true);
    case 'testsWithoutReport':
      return jobs({
        engineerId: me, status: 'SUBMITTED', sample: { is: { deletedAt: null } },
        reportLinks: { none: { deletedAt: null, report: { deletedAt: null, status: { not: 'CANCELLED' } } } },
      }, today, false);
    case 'reportsToPrepare': return reports({ AND: [ownReport, { status: { in: ['DRAFT', 'REVISED'] } }] });
    case 'reportsToApprove': return toApprove(actor);
    case 'reportsToIssue': return reports({ status: 'APPROVED' });
    case 'calibrationDue': return equipmentDue('CALIBRATION', today);
    case 'maintenanceDue': return equipmentDue('MAINTENANCE', today);
  }
}

/** Only lists with something in them are returned. */
export async function myWork(actor: AuthUser, today = todayInIndia()) {
  const sections = await Promise.all(policy.workKeys(actor).map(async (key) => {
    const found = await load(key, actor, today);
    return { key, count: found.count, atLeast: found.atLeast ?? false, items: found.items };
  }));
  return { asOf: today, sections: sections.filter((s) => s.count > 0 || s.atLeast) };
}
