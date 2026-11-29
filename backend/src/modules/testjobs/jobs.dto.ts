import { day, toEquipmentDto } from '../equipment/equipment.dto';
import { todayInIndia } from '../requests/requests.policy';
import { AuthUser } from '../../lib/context';
import * as policy from './jobs.policy';
import { actionsFor, evaluateJob, FullJob, JobRow, parameterDto, storedInput, timerRunning } from './jobs.repository';

const equipmentDto = (e: JobRow['equipment'][number]) => ({
  id: Number(e.equipmentId), equipmentCode: e.equipment.equipmentCode, name: e.equipment.name,
  calibrationRequired: e.equipment.calibrationRequired, certificateNumber: e.certificateNumber,
  calibrationDate: day(e.calibrationDate), calibrationDueDate: day(e.calibrationDueDate),
  calibrationState: toEquipmentDto(e.equipment, todayInIndia()).calibrationState,
});

export const toJobRowDto = (j: JobRow) => ({
  id: Number(j.id), jobNumber: j.jobNumber, status: j.status, verdict: j.verdict,
  sampleId: Number(j.sampleId), sampleCode: j.sample.sampleCode, sampleDescription: j.sample.description,
  requestNumber: j.sample.request.requestNumber, priority: j.sample.request.priority,
  templateCode: j.template.code, templateRevision: j.template.revision, testName: j.template.name,
  engineerId: Number(j.engineerId), engineerName: j.engineer.fullName,
  plannedStart: day(j.plannedStart)!, plannedEnd: day(j.plannedEnd)!,
  overdue: policy.OPEN_JOB_STATUSES.includes(j.status) && day(j.plannedEnd)! < todayInIndia(),
  equipment: j.equipment.map(equipmentDto),
});

export function toJobDetailDto(j: FullJob, actor: AuthUser) {
  const { evaluation, verdict } = evaluateJob(j);
  return {
    ...toJobRowDto(j),
    // A submitted job shows the verdict as it was submitted.
    verdict: j.status === 'SUBMITTED' ? j.verdict : verdict,
    version: j.version, instructions: j.instructions, remarks: j.remarks, layout: j.template.layout,
    rowHeading: j.template.rowHeading, procedureText: j.template.procedureText,
    acceptanceCriteria: j.template.acceptanceCriteria, calibrationLapsed: j.calibrationLapsed,
    cancelReason: j.cancelReason, startedAt: j.startedAt, submittedAt: j.submittedAt,
    submittedBy: j.submitter?.fullName ?? null, createdBy: j.creator.fullName,
    parameters: j.parameters.map(parameterDto), input: storedInput(j), evaluation,
    timer: {
      running: timerRunning(j), totalSeconds: policy.totalSeconds(j.timeEntries, new Date()),
      entries: j.timeEntries.map((e) => ({
        id: Number(e.id), startedAt: e.startedAt, stoppedAt: e.stoppedAt,
        startedBy: e.starter.fullName, stoppedBy: e.stopper?.fullName ?? null,
      })),
    },
    logs: j.logs.map((l) => ({
      id: Number(l.id), loggedOn: day(l.loggedOn)!, counter: l.counter === null ? null : Number(l.counter),
      condition: l.condition, remarks: l.remarks, createdBy: l.creator.fullName,
    })),
    attachments: j.attachments.map((a) => ({
      id: Number(a.id), name: a.originalName, category: a.category, sizeBytes: a.sizeBytes,
      uploadedBy: a.uploader.fullName, createdAt: a.createdAt,
    })),
    events: j.events.map((e) => ({
      id: Number(e.id), eventType: e.eventType, details: e.details, userName: e.performer.fullName, createdAt: e.createdAt,
    })),
    actions: actionsFor(j, actor),
  };
}
