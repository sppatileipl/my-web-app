/**
 * One step from a submitted test job to a digital report with its PDF. The report is an ordinary draft:
 * it can still be edited, and it goes through the same submit, review, approval and issue steps.
 */
import { prisma } from '../../lib/prisma';
import { conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { todayInIndia } from '../requests/requests.policy';
import { Verdict } from '../testmaster/evaluation';
import * as digital from './digital/digital.service';
import { quickConclusion, quickRemarks, quickTitle } from './quick.rules';
import { loadReport } from './reports.repository';
import { createReport } from './reports.service';
import { createReportSchema } from './reports.validation';

const ACTIVE_REPORT = { deletedAt: null, status: { not: 'CANCELLED' } } as const;

export interface QuickResult {
  id: number; reportNumber: string; jobNumbers: string[];
  /** False when the draft was made but the PDF could not be printed. `pdfError` then says why. */
  pdfGenerated: boolean; pdfError: string | null;
}

export async function createQuickReport(
  actor: AuthUser, input: { jobId: number; printFormat: 'INTERNAL' | 'NABL' }, meta: RequestMeta,
): Promise<QuickResult> {
  const job = await prisma.testJob.findFirst({
    where: { id: BigInt(input.jobId), deletedAt: null },
    include: { template: { select: { name: true } }, sample: { include: { request: { include: { product: true } } } } },
  });
  if (!job) throw notFound('Test job');
  if (job.status !== 'SUBMITTED') throw conflict('Results of this test job are not submitted yet');
  const already = await prisma.reportJob.findFirst({
    where: { jobId: job.id, deletedAt: null, report: { is: ACTIVE_REPORT } },
    select: { report: { select: { reportNumber: true } } },
  });
  if (already) throw conflict(`This test job is already in report ${already.report.reportNumber}`);

  // The other finished tests of the same sample that have no report yet go into the same report.
  const siblings = await prisma.testJob.findMany({
    where: {
      sampleId: job.sampleId, deletedAt: null, status: 'SUBMITTED', id: { not: job.id },
      reportLinks: { none: { deletedAt: null, report: { is: ACTIVE_REPORT } } },
    },
    include: { template: { select: { name: true } } }, orderBy: { id: 'asc' },
  });
  const jobs = [job, ...siblings].sort((a, b) => (a.id < b.id ? -1 : 1));
  const facts = jobs.map((j) => ({
    jobNumber: j.jobNumber, testName: j.template.name, verdict: j.verdict as Verdict | null, remarks: j.remarks,
  }));

  const body = createReportSchema.parse({
    sampleId: Number(job.sampleId), engineerId: Number(job.engineerId),
    title: quickTitle(job.sample.request.product.name, facts), labReference: null, ulrNumber: null,
    reportDate: todayInIndia(), conclusion: quickConclusion(facts), remarks: quickRemarks(facts),
    jobIds: jobs.map((j) => Number(j.id)), equipmentIds: [], source: 'DIGITAL', printFormat: input.printFormat,
  });
  const created = await createReport(actor, body, meta);

  let pdfError: string | null = null;
  try {
    const report = await loadReport(prisma, created.id);
    await digital.generate(actor, created.id, { changeNote: '', version: report.version }, meta);
  } catch (e) {
    pdfError = e instanceof Error ? e.message : 'The PDF could not be created';
  }
  return {
    id: created.id, reportNumber: created.reportNumber, jobNumbers: jobs.map((j) => j.jobNumber),
    pdfGenerated: pdfError === null, pdfError,
  };
}
