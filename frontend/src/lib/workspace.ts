import type { Key } from '../i18n/translations';

export interface SearchHit { id: number; ref: string; title: string; detail: string; to: string }
export type SearchKind = 'requests' | 'samples' | 'jobs' | 'reports' | 'issuedReports' | 'equipment';
export interface SearchGroup { kind: SearchKind; items: SearchHit[]; more: boolean }

export const SEARCH_KIND_LABEL: Record<SearchKind, Key> = {
  requests: 'testRequests', samples: 'samples', jobs: 'testJobs', reports: 'testReports',
  issuedReports: 'issuedReports', equipment: 'equipment',
};

export const WORK_LABEL = {
  requestsToApprove: 'workRequestsToApprove', requestsSentBack: 'workRequestsSentBack',
  requestDrafts: 'workRequestDrafts', samplesToReceive: 'workSamplesToReceive',
  samplesToSchedule: 'workSamplesToSchedule', myJobs: 'workMyJobs', testsWithoutReport: 'workTestsWithoutReport',
  reportsToPrepare: 'workReportsToPrepare',
  reportsToApprove: 'workReportsToApprove', reportsToIssue: 'workReportsToIssue',
  calibrationDue: 'workCalibrationDue', maintenanceDue: 'workMaintenanceDue',
} as const satisfies Record<string, Key>;

export interface WorkItem { id: number; ref: string; title: string; due: string | null; overdue: boolean; to: string }
export interface WorkSection { key: keyof typeof WORK_LABEL; count: number; atLeast: boolean; items: WorkItem[] }
export interface MyWork { asOf: string; sections: WorkSection[] }

/** 2026-12-01 shown as 01-12-2026. */
export const showDay = (day: string) => day.split('-').reverse().join('-');
