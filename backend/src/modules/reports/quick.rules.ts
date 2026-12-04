/** Pure rules for "create the report from a submitted test job". No database access. */
import { combineVerdicts, Verdict } from '../testmaster/evaluation';
import { Conclusion } from './reports.policy';

export interface QuickJob { jobNumber: string; testName: string; verdict: Verdict | null; remarks: string | null }

/** The report title: the product and the names of the tests, within the 200 characters a title may have. */
export function quickTitle(productName: string, jobs: Pick<QuickJob, 'testName'>[]): string {
  const tests = [...new Set(jobs.map((j) => j.testName))].join(', ');
  const title = `${productName} - ${tests}`.replace(/\s+/g, ' ').trim();
  return title.length <= 200 ? title : `${title.slice(0, 197)}...`;
}

/** FAIL outweighs OBSERVATION, which outweighs PASS. A job without a verdict gives no conclusion. */
export function quickConclusion(jobs: Pick<QuickJob, 'verdict'>[]): Conclusion | null {
  if (jobs.some((j) => j.verdict === null)) return null;
  return combineVerdicts(jobs.map((j) => j.verdict)) as Conclusion | null;
}

/**
 * The reason that a failed or observed test needs. It is taken from the remarks the engineer had to write when the
 * results were submitted. Null when nothing needs explaining.
 */
export function quickRemarks(jobs: QuickJob[]): string | null {
  const noted = jobs.filter((j) => (j.verdict === 'FAIL' || j.verdict === 'OBSERVATION') && j.remarks?.trim());
  if (!noted.length) return null;
  const text = noted.length === 1
    ? noted[0].remarks!.trim()
    : noted.map((j) => `${j.jobNumber}: ${j.remarks!.trim()}`).join('\n');
  return text.length <= 2000 ? text : `${text.slice(0, 1997)}...`;
}
