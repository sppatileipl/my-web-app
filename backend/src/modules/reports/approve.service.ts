/** Approval, optionally followed at once by issuing the report. */
import { prisma } from '../../lib/prisma';
import { AuthUser, RequestMeta } from '../../lib/context';
import { issueReport } from './issue.service';
import { loadReport } from './reports.repository';
import { approveReport } from './reports.service';

export interface ApproveResult {
  /** True when the report was issued in the same step. */
  issued: boolean;
  /** Why the report was not issued, when the approver asked for it. The report stays approved. */
  issueError: string | null;
}

export async function approveAndMaybeIssue(
  actor: AuthUser, id: number, input: { comment: string; version: number; issueNow: boolean }, meta: RequestMeta,
): Promise<ApproveResult> {
  await approveReport(actor, id, { comment: input.comment, version: input.version }, meta);
  if (!input.issueNow) return { issued: false, issueError: null };
  // Issuing is a separate duty: an approver who may not issue only approves.
  if (!actor.permissions.includes('reports.issue')) {
    return { issued: false, issueError: 'You may approve but not issue reports. Ask a person who may issue.' };
  }
  try {
    const report = await loadReport(prisma, id);
    await issueReport(actor, id, report.version, meta);
    return { issued: true, issueError: null };
  } catch (e) {
    return { issued: false, issueError: e instanceof Error ? e.message : 'The report could not be issued' };
  }
}
