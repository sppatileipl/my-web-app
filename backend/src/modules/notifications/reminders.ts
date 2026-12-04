/**
 * Due and overdue reminders. Runs shortly after start and then every hour. The unique reminder key makes
 * repeated runs harmless.
 */
import { prisma } from '../../lib/prisma';
import { day } from '../equipment/equipment.dto';
import { toDbDate } from '../equipment/equipment.repository';
import { todayInIndia } from '../requests/requests.policy';
import { OPEN_JOB_STATUSES } from '../testjobs/jobs.policy';
import {
  addDays, dueStage, NotificationType, reminderKey,
} from './notifications.policy';
import { loadReminderDays } from '../settings/settings.service';
import { activeUsers, holders, notify } from './notify';

export async function sendReminders(today = todayInIndia()) {
  let sent = 0;
  const periods = await loadReminderDays(prisma);
  const jobs = await prisma.testJob.findMany({
    where: {
      deletedAt: null, status: { in: OPEN_JOB_STATUSES },
      plannedEnd: { lte: toDbDate(addDays(today, periods.testDueDays))! },
    },
    select: { id: true, jobNumber: true, engineerId: true, plannedEnd: true },
  });
  const assigners = jobs.length ? await holders(prisma, ['jobs.assign']) : [];
  for (const job of jobs) {
    const due = day(job.plannedEnd)!;
    const stage = dueStage(due, today, periods.testDueDays);
    if (!stage) continue;
    const type: NotificationType = stage === 'DUE' ? 'TEST_DUE' : 'TEST_OVERDUE';
    const engineer = await activeUsers(prisma, [Number(job.engineerId)]);
    sent += await notify(prisma, stage === 'OVERDUE' ? [...engineer, ...assigners] : engineer, {
      type, params: { number: job.jobNumber, date: due }, link: `/test-jobs/${job.id}`,
      dedupeKey: reminderKey(type, job.id, due),
    });
  }

  const kinds = [
    { field: 'calibrationDueDate', days: periods.calibrationDueDays, permission: 'equipment.calibrate',
      due: 'CALIBRATION_DUE', overdue: 'CALIBRATION_OVERDUE', onlyCalibrated: true },
    { field: 'maintenanceDueDate', days: periods.maintenanceDueDays, permission: 'equipment.maintain',
      due: 'MAINTENANCE_DUE', overdue: 'MAINTENANCE_OVERDUE', onlyCalibrated: false },
  ] as const;
  for (const kind of kinds) {
    const machines = await prisma.equipment.findMany({
      where: {
        deletedAt: null, status: { not: 'RETIRED' },
        ...(kind.onlyCalibrated ? { calibrationRequired: true } : {}),
        // Written out instead of a computed key, so that the Prisma types check the field names.
        ...(kind.field === 'calibrationDueDate'
          ? { calibrationDueDate: { lte: toDbDate(addDays(today, kind.days))! } }
          : { maintenanceDueDate: { lte: toDbDate(addDays(today, kind.days))! } }),
      },
      select: { id: true, equipmentCode: true, calibrationDueDate: true, maintenanceDueDate: true },
    });
    if (!machines.length) continue;
    const people = await holders(prisma, [kind.permission]);
    for (const machine of machines) {
      const due = day(machine[kind.field])!;
      const stage = dueStage(due, today, kind.days);
      if (!stage) continue;
      const type: NotificationType = stage === 'DUE' ? kind.due : kind.overdue;
      sent += await notify(prisma, people, {
        type, params: { number: machine.equipmentCode, date: due }, link: `/equipment/${machine.id}`,
        dedupeKey: reminderKey(type, machine.id, due),
      });
    }
  }
  return sent;
}

const HOUR = 60 * 60 * 1000;

/** Returns a function that stops the timers. */
export function startReminders() {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    sendReminders()
      .catch((e) => console.error('Reminders failed:', e))
      .finally(() => { running = false; });
  };
  const first = setTimeout(run, 10_000);
  const every = setInterval(run, HOUR);
  first.unref();
  every.unref();
  return () => { clearTimeout(first); clearInterval(every); };
}
