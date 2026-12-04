/** Collects the content of a digital report from the database. */
import crypto from 'node:crypto';
import { Db } from '../../../lib/prisma';
import { day } from '../../equipment/equipment.dto';
import { todayInIndia } from '../../requests/requests.policy';
import { evaluateJob, loadJob, parameterDto } from '../../testjobs/jobs.repository';
import { totalSeconds } from '../../testjobs/jobs.policy';
import { FullReport } from '../reports.repository';
import { isEditable } from '../reports.policy';
import { defaultStatement, fingerprint } from './report-rules';
import { ReportData, ReportJobData, ReportMachineData } from './report-types';

/** Calendar date in India of a stored timestamp. */
const indiaDate = (d: Date) => todayInIndia(d);

export async function buildReportData(db: Db, report: FullReport): Promise<ReportData> {
  const sample = await db.sample.findFirstOrThrow({
    where: { id: report.sampleId },
    include: { request: { include: { customer: true, product: true, department: true } } },
  });
  const request = sample.request;
  const jobs: ReportJobData[] = [];
  const machines: ReportMachineData[] = [];

  for (const link of report.jobs) {
    const job = await loadJob(db, Number(link.jobId));
    const template = await db.testTemplate.findFirstOrThrow({
      where: { id: job.templateId }, include: { testType: true },
    });
    const { evaluation } = evaluateJob(job);
    const starts = job.timeEntries.map((e) => e.startedAt.getTime());
    const stops = job.timeEntries.flatMap((e) => (e.stoppedAt ? [e.stoppedAt.getTime()] : []));
    jobs.push({
      jobNumber: job.jobNumber, testName: job.template.name, templateCode: job.template.code,
      templateRevision: job.template.revision, layout: job.template.layout, rowHeading: job.template.rowHeading,
      method: `${template.code} - ${template.name}`,
      standard: template.referenceStandard,
      discipline: template.testType?.discipline ?? '', engineerName: job.engineer.fullName,
      startedOn: starts.length ? indiaDate(new Date(Math.min(...starts))) : null,
      endedOn: stops.length ? indiaDate(new Date(Math.max(...stops))) : null,
      testMinutes: Math.floor(totalSeconds(job.timeEntries, new Date()) / 60),
      acceptanceCriteria: job.template.acceptanceCriteria, verdict: job.verdict, remarks: job.remarks,
      calibrationLapsed: job.calibrationLapsed,
      parameters: job.parameters.map(parameterDto).map((p) => ({
        key: p.key, name: p.name, clauseNo: p.clauseNo, kind: p.kind,
        specification: [p.specification, p.condition].filter(Boolean).join('\n') || null,
        scope: p.scope, unit: p.unit, min: p.min, max: p.max,
      })),
      common: evaluation.common, rows: evaluation.rows, stats: evaluation.stats,
      logs: job.logs.map((l) => ({
        date: day(l.loggedOn)!, counter: l.counter === null ? null : Number(l.counter),
        condition: l.condition, remarks: l.remarks,
      })),
      photos: report.includePhotos
        ? job.attachments.filter((a) => a.category === 'PHOTO' && ['image/png', 'image/jpeg'].includes(a.mimeType))
          .map((a) => ({ id: Number(a.id), name: a.originalName, sha256: a.sha256, sizeBytes: a.sizeBytes }))
        : [],
    });
  }

  // Machines of the linked jobs (with the certificate recorded for the test) and those added by hand.
  const used = [
    ...(await db.testJobEquipment.findMany({
      where: { jobId: { in: report.jobs.map((l) => l.jobId) }, deletedAt: null },
      include: { equipment: true }, orderBy: { id: 'asc' },
    })),
    ...(await db.reportEquipment.findMany({
      where: { reportId: report.id, deletedAt: null }, include: { equipment: true }, orderBy: { id: 'asc' },
    })),
  ];
  for (const u of used) {
    const row: ReportMachineData = {
      equipmentCode: u.equipment.equipmentCode, name: u.equipment.name, make: u.equipment.make,
      model: u.equipment.model, serialNumber: u.equipment.serialNumber,
      certificateNumber: u.certificateNumber, calibrationDueDate: day(u.calibrationDueDate),
    };
    if (!machines.some((m) => m.equipmentCode === row.equipmentCode && m.certificateNumber === row.certificateNumber)) {
      machines.push(row);
    }
  }

  return {
    ...(report.printFormat === 'NABL' ? { printFormat: 'NABL' as const } : {}),
    reportNumber: report.reportNumber, labReference: report.labReference, ulrNumber: report.ulrNumber,
    title: report.title, reportDate: day(report.reportDate)!, conclusion: report.conclusion,
    statement: report.statement ?? defaultStatement(report.conclusion), remarks: report.remarks,
    customerDetails: report.customerDetails
      ?? request.customer?.name ?? `Internal request: ${request.department.name} department`,
    requestNumber: request.requestNumber, projectName: request.projectName,
    productCode: report.productCode ?? request.product.code, productGroup: report.productGroup,
    productName: request.product.name, sampleCode: sample.sampleCode, sampleDescription: sample.description,
    batchNumber: sample.batchNumber, serialNumbers: sample.serialNumbers,
    quantity: `${sample.quantity} ${sample.unit}`, receivedOn: indiaDate(sample.receivedAt),
    specification: report.specification, environment: report.environment, engineerName: report.engineer.fullName,
    jobs, equipment: machines,
  };
}

/** True when the latest PDF of a digital draft no longer shows the present data. */
export async function isPdfOutdated(db: Db, report: FullReport) {
  if (report.source !== 'DIGITAL' || !isEditable(report.status) || !report.currentVersion) return false;
  const latest = report.revisions.find((r) => r.versionNo === report.currentVersion);
  return latest?.dataHash !== fingerprint(await buildReportData(db, report));
}

export const sha256 = (content: Buffer) => crypto.createHash('sha256').update(content).digest('hex');
