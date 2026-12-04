/** Pure rules for the global search and the "My work" page. */
import { canViewAny } from '../requests/requests.policy';

export interface Actor { id: number; roleCode: string; departmentId: number | null; permissions: string[] }

export const SEARCH_LIMIT = 5;
export const WORK_LIMIT = 5;
/** Reports are checked one by one for separation of duties, so the number read is limited. */
export const SIGNING_SCAN_LIMIT = 200;

export const SEARCH_KINDS = ['requests', 'samples', 'jobs', 'reports', 'issuedReports', 'equipment'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

/** The record types a user may search. Each follows the permission of its own list page. */
export function searchKinds(a: Actor): SearchKind[] {
  const has = (p: string) => a.permissions.includes(p);
  const allowed: Record<SearchKind, boolean> = {
    requests: canViewAny(a),
    samples: has('samples.view'),
    jobs: has('jobs.view'),
    reports: has('reports.view'),
    // People who see the laboratory's reports would only get the same reports twice.
    issuedReports: has('reports.view_issued') && !has('reports.view'),
    equipment: has('equipment.view'),
  };
  return SEARCH_KINDS.filter((k) => allowed[k]);
}

/** In the order in which they are shown. */
export const WORK_KEYS = [
  'requestsToApprove', 'requestsSentBack', 'requestDrafts', 'samplesToReceive', 'samplesToSchedule',
  'myJobs', 'testsWithoutReport', 'reportsToPrepare', 'reportsToApprove', 'reportsToIssue',
  'calibrationDue', 'maintenanceDue',
] as const;
export type WorkKey = (typeof WORK_KEYS)[number];

const NEEDS: Record<WorkKey, string> = {
  requestsToApprove: 'requests.approve', requestsSentBack: 'requests.create', requestDrafts: 'requests.create',
  samplesToReceive: 'samples.manage', samplesToSchedule: 'jobs.assign', myJobs: 'results.enter',
  testsWithoutReport: 'reports.prepare', reportsToPrepare: 'reports.prepare',
  reportsToApprove: 'reports.approve', reportsToIssue: 'reports.issue',
  calibrationDue: 'equipment.calibrate', maintenanceDue: 'equipment.maintain',
};

/** Opening the record needs the view permission too, so a list without it is not offered. */
const OPENS_WITH: Partial<Record<WorkKey, string>> = {
  samplesToReceive: 'samples.view', samplesToSchedule: 'samples.view', myJobs: 'jobs.view',
  testsWithoutReport: 'jobs.view', reportsToPrepare: 'reports.view',
  reportsToApprove: 'reports.view', reportsToIssue: 'reports.view',
  calibrationDue: 'equipment.view', maintenanceDue: 'equipment.view',
};

export function workKeys(a: Actor): WorkKey[] {
  const has = (p: string) => a.permissions.includes(p);
  return WORK_KEYS.filter((k) => has(NEEDS[k]) && (!OPENS_WITH[k] || has(OPENS_WITH[k]!))
    && (!k.startsWith('request') || canViewAny(a)));
}

/** Department whose waiting requests a person decides: any for Super Admin, otherwise their own. */
export const approvalDepartment = (a: Actor): number | null =>
  (a.roleCode === 'SUPER_ADMIN' ? null : a.departmentId ?? -1);

/** Own drafts can be worked on only for a department the person may still raise requests for. */
export const ownRequestDepartment = (a: Actor): number | null =>
  (a.permissions.includes('requests.create_any_department') ? null : a.departmentId ?? -1);
