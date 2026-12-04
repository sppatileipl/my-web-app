import { day } from '../equipment/equipment.dto';
import { AuthUser } from '../../lib/context';
import { dutyConflict, submitBlockers } from './reports.policy';
import { actionsFor, factsOf, FullReport, issuedVersionNo, ReportRow } from './reports.repository';

export const toReportRowDto = (r: ReportRow) => ({
  id: Number(r.id), reportNumber: r.reportNumber, source: r.source, title: r.title, labReference: r.labReference,
  status: r.status, conclusion: r.conclusion, reportDate: day(r.reportDate)!, currentVersion: r.currentVersion,
  sampleId: Number(r.sampleId), sampleCode: r.sample.sampleCode, sampleDescription: r.sample.description,
  requestId: Number(r.requestId), requestNumber: r.request.requestNumber,
  engineerId: Number(r.engineerId), engineerName: r.engineer.fullName,
  issueCount: r.issueCount,
});

export const linkedJobs = (r: FullReport) =>
  r.jobs.map((l) => ({ jobNumber: l.job.jobNumber, status: l.job.status, verdict: l.job.verdict }));

/** Stored file names and hashes of the disk layout are never sent. The SHA-256 lets a reader verify a copy. */
export function toReportDetailDto(r: FullReport, actor: AuthUser, unlinkedFailedJobs: string[], pdfOutdated: boolean) {
  const actions = actionsFor(r, actor);
  return {
    ...toReportRowDto(r),
    version: r.version, ulrNumber: r.ulrNumber, remarks: r.remarks, returnReason: r.returnReason,
    customerDetails: r.customerDetails, productCode: r.productCode, productGroup: r.productGroup,
    specification: r.specification, environment: r.environment, statement: r.statement, includePhotos: r.includePhotos, printFormat: r.printFormat,
    pdfOutdated,
    cancelReason: r.cancelReason, createdBy: r.creator.fullName,
    submittedBy: r.submitter?.fullName ?? null, submittedAt: r.submittedAt,
    reviewedBy: r.reviewer?.fullName ?? null, reviewedAt: r.reviewedAt,
    approvedBy: r.approver?.fullName ?? null, approvedAt: r.approvedAt,
    revisionReason: r.revisionReason,
    // Explains a missing Approve button to someone who holds that permission.
    dutyConflict: r.status === 'UNDER_REVIEW'
      && actor.permissions.includes('reports.approve')
      ? dutyConflict(factsOf(r), actor.id) : null,
    issues: r.issues.map((i) => ({
      id: Number(i.id), issueNo: i.issueNo, revisionNo: i.version.versionNo, reason: i.reason,
      reviewedBy: i.reviewer.fullName, approvedBy: i.approver.fullName, issuedBy: i.issuer.fullName,
      issuedAt: i.issuedAt, fileName: i.originalName, sha256: i.sha256,
    })),
    jobs: r.jobs.map(({ job }) => ({
      id: Number(job.id), jobNumber: job.jobNumber, status: job.status, verdict: job.verdict,
      testName: job.template.name, templateCode: job.template.code, engineerName: job.engineer.fullName,
    })),
    jobEquipment: r.jobs.flatMap(({ job }) => job.equipment.map((e) => ({
      id: Number(e.equipmentId), equipmentCode: e.equipment.equipmentCode, name: e.equipment.name,
      certificateNumber: e.certificateNumber, calibrationDueDate: day(e.calibrationDueDate), jobNumber: job.jobNumber,
    }))),
    equipment: r.equipment.map((e) => ({
      id: Number(e.equipmentId), equipmentCode: e.equipment.equipmentCode, name: e.equipment.name,
      certificateNumber: e.certificateNumber, calibrationDueDate: day(e.calibrationDueDate),
    })),
    revisions: r.revisions.map((v) => ({
      id: Number(v.id), versionNo: v.versionNo, changeNote: v.changeNote, uploadedBy: v.uploader.fullName,
      createdAt: v.createdAt,
      files: v.files.map((f) => ({ id: Number(f.id), name: f.originalName, sizeBytes: f.sizeBytes, sha256: f.sha256 })),
    })),
    events: r.events.map((e) => ({
      id: Number(e.id), eventType: e.eventType, details: e.details, userName: e.performer.fullName, createdAt: e.createdAt,
    })),
    unlinkedFailedJobs,
    submitBlockers: actions.edit
      ? submitBlockers({
        currentVersion: r.currentVersion, conclusion: r.conclusion, remarks: r.remarks, jobs: linkedJobs(r),
        source: r.source, printFormat: r.printFormat, ulrNumber: r.ulrNumber, pdfOutdated,
        issuedVersionNo: issuedVersionNo(r),
      })
      : [],
    actions,
  };
}
