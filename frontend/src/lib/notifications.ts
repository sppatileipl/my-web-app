import { Key } from '../i18n/translations';

export interface AppNotification {
  id: number; type: string; params: { number?: string; date?: string }; link: string;
  readAt: string | null; createdAt: string;
}

export const NOTIFICATION_TEXT: Record<string, Key> = {
  REQUEST_APPROVAL_PENDING: 'ntRequestApprovalPending', REQUEST_NEW_FOR_LAB: 'ntRequestNewForLab',
  REQUEST_APPROVED: 'ntRequestApproved', REQUEST_REJECTED: 'ntRequestRejected', REQUEST_SENT_BACK: 'ntRequestSentBack',
  TEST_ASSIGNED: 'ntTestAssigned', TEST_UNASSIGNED: 'ntTestUnassigned', TEST_CANCELLED: 'ntTestCancelled',
  TEST_REOPENED: 'ntTestReopened', RESULT_SUBMITTED: 'ntResultSubmitted', TEST_FAILED: 'ntTestFailed',
  TEST_DUE: 'ntTestDue', TEST_OVERDUE: 'ntTestOverdue', REPORT_REVIEW_PENDING: 'ntReportReviewPending',
  REPORT_APPROVAL_PENDING: 'ntReportApprovalPending', REPORT_ISSUE_PENDING: 'ntReportIssuePending',
  REPORT_RETURNED: 'ntReportReturned', REPORT_ISSUED: 'ntReportIssued', REPORT_REVISING: 'ntReportRevising',
  REPORT_WITHDRAWN: 'ntReportWithdrawn', CALIBRATION_DUE: 'ntCalibrationDue',
  CALIBRATION_OVERDUE: 'ntCalibrationOverdue', MAINTENANCE_DUE: 'ntMaintenanceDue',
  MAINTENANCE_OVERDUE: 'ntMaintenanceOverdue',
};
