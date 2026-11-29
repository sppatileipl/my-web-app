/** Maintenance planning and execution. A running record puts the machine under maintenance. */
import { EquipmentMaintenance, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { todayInIndia } from '../requests/requests.policy';
import * as policy from './equipment.policy';
import { day, toMaintenanceDto, toMaintenanceRowDto } from './equipment.dto';
import { addEvent, lockEquipment, refreshSummary, toDbDate } from './equipment.repository';
import {
  createMaintenanceSchema, maintenanceActionSchema, maintenanceListQuery, updateMaintenanceSchema,
} from './equipment.validation';

const include = { creator: { select: { fullName: true } } } as const;
const stale = () => conflict('This maintenance record was changed by someone else. Reload and try again.');

const snapshot = async (db: Db, id: bigint) =>
  toMaintenanceDto(await db.equipmentMaintenance.findUniqueOrThrow({ where: { id }, include }));

async function lockRecord(db: Db, equipmentId: number, recordId: number, version: number) {
  const equipment = await lockEquipment(db, equipmentId);
  if (equipment.status === 'RETIRED') throw conflict('Retired equipment cannot be changed');
  const record = await db.equipmentMaintenance.findFirst({ where: { id: BigInt(recordId), equipmentId: equipment.id } });
  if (!record) throw notFound('Maintenance record');
  if (record.version !== version) throw stale();
  return { equipment, record };
}

export async function listMaintenance(q: z.output<typeof maintenanceListQuery>) {
  const and: Prisma.EquipmentMaintenanceWhereInput[] = [{ equipment: { is: { deletedAt: null } } }];
  if (q.status) and.push({ status: q.status });
  if (q.maintenanceType) and.push({ maintenanceType: q.maintenanceType });
  if (q.equipmentId) and.push({ equipmentId: BigInt(q.equipmentId) });
  if (q.from) and.push({ scheduledDate: { gte: toDbDate(q.from)! } });
  if (q.to) and.push({ scheduledDate: { lte: toDbDate(q.to)! } });
  if (q.overdueOnly === 'true') and.push({ status: 'SCHEDULED', scheduledDate: { lt: toDbDate(todayInIndia())! } });
  if (q.search) {
    const match = { contains: q.search, mode: 'insensitive' as const };
    and.push({ OR: [
      { description: match }, { performedByName: match },
      { equipment: { is: { equipmentCode: match } } }, { equipment: { is: { name: match } } },
    ] });
  }
  const where: Prisma.EquipmentMaintenanceWhereInput = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.equipmentMaintenance.findMany({
      where, include: { ...include, equipment: true },
      orderBy: [{ scheduledDate: q.sortDir }, { id: 'desc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.equipmentMaintenance.count({ where }),
  ]);
  return { data: rows.map(toMaintenanceRowDto), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function scheduleMaintenance(
  actor: AuthUser, equipmentId: number, input: z.output<typeof createMaintenanceSchema>, meta: RequestMeta,
) {
  return prisma.$transaction(async (db) => {
    const equipment = await lockEquipment(db, equipmentId);
    if (equipment.status === 'RETIRED') throw conflict('Retired equipment cannot be scheduled for maintenance');
    const row = await db.equipmentMaintenance.create({
      data: {
        equipmentId: equipment.id, maintenanceType: input.maintenanceType, description: input.description,
        scheduledDate: toDbDate(input.scheduledDate)!, createdBy: BigInt(actor.id),
      },
    });
    await refreshSummary(db, equipment.id);
    await addEvent(db, equipment, actor, 'MAINTENANCE_SCHEDULED',
      `${input.maintenanceType} · ${input.scheduledDate} · ${input.description}`);
    const dto = await snapshot(db, row.id);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'CREATE', entityType: 'maintenance', entityId: dto.id,
      newValue: { equipmentCode: equipment.equipmentCode, ...dto },
    });
    return { id: dto.id };
  });
}

export async function updateMaintenance(
  actor: AuthUser, equipmentId: number, recordId: number,
  input: z.output<typeof updateMaintenanceSchema>, meta: RequestMeta,
) {
  await prisma.$transaction(async (db) => {
    const { equipment, record } = await lockRecord(db, equipmentId, recordId, input.version);
    if (record.status !== 'SCHEDULED') throw conflict('Only a scheduled record can be edited');
    const before = await snapshot(db, record.id);
    await db.equipmentMaintenance.update({
      where: { id: record.id },
      data: {
        maintenanceType: input.maintenanceType, description: input.description,
        scheduledDate: toDbDate(input.scheduledDate)!, version: { increment: 1 },
      },
    });
    await refreshSummary(db, equipment.id);
    await addEvent(db, equipment, actor, 'MAINTENANCE_UPDATED', `${input.maintenanceType} · ${input.scheduledDate}`);
    await writeAudit(db, meta, {
      userId: actor.id, action: 'UPDATE', entityType: 'maintenance', entityId: recordId,
      oldValue: before, newValue: await snapshot(db, record.id),
    });
  });
}

type ActionInput = z.output<typeof maintenanceActionSchema>;

/** Returns the record changes and the machine status that follows from an action. */
async function planAction(db: Db, record: EquipmentMaintenance, input: ActionInput, status: string, interval: number | null) {
  const otherRunning = await db.equipmentMaintenance.count({
    where: { equipmentId: record.equipmentId, status: 'IN_PROGRESS', NOT: { id: record.id } },
  });

  if (input.action === 'start') {
    if (otherRunning) throw conflict('Another maintenance job is already in progress on this equipment');
    return {
      data: { status: 'IN_PROGRESS', startedOn: toDbDate(input.startedOn), equipmentStatusBefore: status },
      equipmentStatus: 'UNDER_MAINTENANCE', event: 'MAINTENANCE_STARTED', detail: record.description,
    };
  }

  if (input.action === 'cancel') {
    return {
      data: { status: 'CANCELLED', cancelReason: input.reason },
      equipmentStatus: record.status === 'IN_PROGRESS' ? record.equipmentStatusBefore! : status,
      event: 'MAINTENANCE_CANCELLED', detail: input.reason,
    };
  }

  const startedOn = day(record.startedOn) ?? input.startedOn ?? input.completedOn;
  if (input.completedOn < startedOn) throw badRequest('Completion date cannot be before the start date');
  let nextDueDate: string | null = null;
  if (record.maintenanceType === 'PREVENTIVE') {
    nextDueDate = input.nextDueDate ?? (interval ? policy.addMonths(input.completedOn, interval) : null);
    if (nextDueDate && nextDueDate <= input.completedOn) throw badRequest('Next due date must be after the completion date');
  }
  return {
    data: {
      status: 'COMPLETED', startedOn: toDbDate(startedOn), completedOn: toDbDate(input.completedOn),
      completedAt: new Date(), actionTaken: input.actionTaken, performedByName: input.performedByName,
      cost: input.cost, nextDueDate: toDbDate(nextDueDate), recalibrationRequired: input.recalibrationRequired,
    },
    // While a different job is still running, the machine stays under maintenance.
    equipmentStatus: otherRunning ? status : input.statusAfter,
    event: 'MAINTENANCE_COMPLETED', detail: input.actionTaken,
  };
}

export async function maintenanceAction(
  actor: AuthUser, equipmentId: number, recordId: number, input: ActionInput, meta: RequestMeta,
) {
  await prisma.$transaction(async (db) => {
    const { equipment, record } = await lockRecord(db, equipmentId, recordId, input.version);
    if (!policy.maintenanceActions(record.status).includes(input.action)) {
      throw conflict('This action is not allowed in the current maintenance status');
    }
    if (input.action === 'complete') {
      const statusBeforeWork = record.status === 'IN_PROGRESS' ? record.equipmentStatusBefore! : equipment.status;
      if (!policy.mayFinishAs(statusBeforeWork, input.statusAfter, actor.permissions)) {
        throw forbidden('This equipment was out of service. Only a user who manages equipment can return it to service.');
      }
    }
    const plan = await planAction(db, record, input, equipment.status, equipment.maintenanceIntervalMonths);
    const before = await snapshot(db, record.id);
    await db.equipmentMaintenance.update({ where: { id: record.id }, data: { ...plan.data, version: { increment: 1 } } });
    if (plan.equipmentStatus !== equipment.status) {
      await db.equipment.update({
        where: { id: equipment.id }, data: { status: plan.equipmentStatus, version: { increment: 1 } },
      });
    }
    await refreshSummary(db, equipment.id);
    await addEvent(db, equipment, actor, plan.event, plan.detail, plan.equipmentStatus,
      plan.equipmentStatus !== equipment.status ? equipment.status : null);
    await writeAudit(db, meta, {
      userId: actor.id, action: plan.event.replace('MAINTENANCE_', ''), entityType: 'maintenance', entityId: recordId,
      oldValue: { ...before, equipmentStatus: equipment.status },
      newValue: { ...(await snapshot(db, record.id)), equipmentStatus: plan.equipmentStatus },
    });
  });
}
