/** Who is told about each workflow step. */
import { Db } from '../../lib/prisma';
import { NotificationType } from './notifications.policy';
import { activeUsers, holders, notify } from './notify';

export async function requestEvent(
  db: Db, actorId: number,
  request: { id: bigint; requestNumber: string; requesterId: bigint; departmentId: bigint },
  action: string, newStatus: string,
) {
  const params = { number: request.requestNumber };
  const link = `/requests/${request.id}`;
  const decision: Record<string, NotificationType> = {
    approve: 'REQUEST_APPROVED', reject: 'REQUEST_REJECTED', send_back: 'REQUEST_SENT_BACK',
  };
  if (decision[action]) {
    await notify(db, await activeUsers(db, [Number(request.requesterId)], [actorId]), { type: decision[action], params, link });
  }
  if (newStatus === 'PENDING_APPROVAL') {
    // The same people who may approve: the department's approvers, never the requester.
    const approvers = await db.user.findMany({
      where: {
        departmentId: request.departmentId, status: 'ACTIVE', deletedAt: null,
        id: { notIn: [request.requesterId, BigInt(actorId)] },
        role: { permissions: { some: { permission: { code: 'requests.approve' } } } },
      },
      select: { id: true },
    });
    await notify(db, approvers.map((u) => Number(u.id)), { type: 'REQUEST_APPROVAL_PENDING', params, link });
  }
  if (newStatus === 'SUBMITTED_TO_LAB') {
    await notify(db, await holders(db, ['jobs.assign'], [actorId]), { type: 'REQUEST_NEW_FOR_LAB', params, link });
  }
}

interface JobRef { id: number | bigint; jobNumber: string }
const jobNotice = (type: NotificationType, job: JobRef) =>
  ({ type, params: { number: job.jobNumber }, link: `/test-jobs/${job.id}` });

export async function jobEngineerEvent(
  db: Db, actorId: number, type: 'TEST_ASSIGNED' | 'TEST_UNASSIGNED' | 'TEST_CANCELLED' | 'TEST_REOPENED', job: JobRef, engineerId: number,
) {
  await notify(db, await activeUsers(db, [engineerId], [actorId]), jobNotice(type, job));
}

export async function resultEvent(db: Db, actorId: number, job: JobRef, verdict: string | null) {
  await notify(db, await holders(db, ['jobs.assign'], [actorId]), jobNotice('RESULT_SUBMITTED', job));
  if (verdict === 'FAIL') {
    await notify(db, await holders(db, ['jobs.assign'], [actorId]), jobNotice('TEST_FAILED', job));
  }
}

interface ReportRef { id: bigint; reportNumber: string }
const reportNotice = (type: NotificationType, report: ReportRef, link = `/reports/${report.id}`) =>
  ({ type, params: { number: report.reportNumber }, link });

/** Tells the next signer. `exclude` holds the people who may not sign this report. */
export async function reportPending(
  db: Db, actorId: number, report: ReportRef,
  type: 'REPORT_APPROVAL_PENDING' | 'REPORT_ISSUE_PENDING', exclude: number[],
) {
  const permission = {
    REPORT_APPROVAL_PENDING: 'reports.approve',
    REPORT_ISSUE_PENDING: 'reports.issue',
  }[type];
  await notify(db, await holders(db, [permission], [actorId, ...exclude]), reportNotice(type, report));
}

export async function reportReturned(db: Db, actorId: number, report: ReportRef, preparers: number[]) {
  await notify(db, await activeUsers(db, preparers, [actorId]), reportNotice('REPORT_RETURNED', report));
}

/** The requesting department: the requester, and heads of that department. Both must be allowed to see it. */
export async function reportForDepartment(
  db: Db, actorId: number, report: ReportRef & { requestId: bigint },
  type: 'REPORT_ISSUED' | 'REPORT_REVISING' | 'REPORT_WITHDRAWN',
) {
  const request = await db.testRequest.findFirstOrThrow({
    where: { id: report.requestId }, select: { requesterId: true, departmentId: true },
  });
  const may = (code: string) => ({ role: { permissions: { some: { permission: { code } } } } });
  const users = await db.user.findMany({
    where: {
      status: 'ACTIVE', deletedAt: null, id: { not: BigInt(actorId) },
      AND: [
        may('reports.view_issued'),
        { OR: [{ id: request.requesterId }, { departmentId: request.departmentId, ...may('requests.view_department') }] },
      ],
    },
    select: { id: true },
  });
  await notify(db, users.map((u) => Number(u.id)), reportNotice(type, report, '/issued-reports'));
}
