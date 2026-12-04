/** The engineer's work on a job: timer, results, check points and submission. */
import { z } from 'zod';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { day } from '../equipment/equipment.dto';
import { todayInIndia } from '../requests/requests.policy';
import { evaluate, Verdict } from '../testmaster/evaluation';
import { resultEvent } from '../notifications/events';
import * as policy from './jobs.policy';
import * as v from './jobs.validation';
import { equipmentSnapshots } from './jobs.service';
import {
  addEvent, auditJob, evaluateJob, FullJob, lockJob, parameterDto, refreshVerdict, requireAction,
  storedInput, touch,
} from './jobs.repository';

async function startTimer(db: Db, actor: AuthUser, job: FullJob) {
  requireAction(job, actor, 'startTimer');
  const sample = await db.$queryRaw<{ status: string }[]>`
    SELECT status FROM samples WHERE id = ${job.sampleId} AND deleted_at IS NULL FOR SHARE`;
  if (!policy.TESTABLE_SAMPLE_STATUSES.includes(sample[0]?.status ?? '')) {
    throw conflict('The sample is not available for testing (check its status)');
  }
  // Expired calibration blocks every new start, including a restart after a break.
  const machines = await equipmentSnapshots(db, job.equipment.map((e) => Number(e.equipmentId)), todayInIndia());
  for (const m of machines) {
    await db.testJobEquipment.updateMany({
      where: { jobId: job.id, equipmentId: m.equipmentId, deletedAt: null },
      data: {
        certificateNumber: m.certificateNumber, calibrationDate: m.calibrationDate, calibrationDueDate: m.calibrationDueDate,
      },
    });
  }
  const now = new Date();
  await db.testJobTimeEntry.create({ data: { jobId: job.id, startedAt: now, startedBy: BigInt(actor.id) } });
  await touch(db, job.id, { status: 'IN_PROGRESS', startedAt: job.startedAt ?? now });
  return machines.map((m) => `${m.equipmentCode} (${m.certificateNumber ?? 'no certificate'})`).join(', ') || null;
}

async function stopTimer(db: Db, actor: AuthUser, job: FullJob) {
  requireAction(job, actor, 'stopTimer');
  const open = job.timeEntries.find((e) => !e.stoppedAt)!;
  await db.testJobTimeEntry.update({ where: { id: open.id }, data: { stoppedAt: new Date(), stoppedBy: BigInt(actor.id) } });
  const lapsed = policy.lapsedOn(job.equipment.map((e) => ({
    equipmentCode: e.equipment.equipmentCode, calibrationRequired: e.equipment.calibrationRequired,
    calibrationDueDate: day(e.calibrationDueDate),
  })), todayInIndia());
  await touch(db, job.id, lapsed.length ? { calibrationLapsed: true } : {});
  if (!lapsed.length) return null;
  await refreshVerdict(db, Number(job.id));
  return `Calibration ran out during this run: ${lapsed.map((e) => e.equipmentCode).join(', ')}`;
}

export async function timer(actor: AuthUser, id: number, input: z.output<typeof v.timerSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id, input.version);
    const start = input.action === 'start';
    const details = start ? await startTimer(db, actor, job) : await stopTimer(db, actor, job);
    const eventType = start ? 'TIMER_STARTED' : 'TIMER_STOPPED';
    await addEvent(db, job.id, actor, eventType, details);
    await auditJob(db, meta, actor, 'UPDATE', job.id, { status: job.status },
      { event: eventType, status: start ? 'IN_PROGRESS' : job.status, details });
  }, { timeout: 20_000 });
}

/** Saves a draft. Only changed cells are written; removed cells are soft deleted. */
export async function saveResults(actor: AuthUser, id: number, input: z.output<typeof v.resultsSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id, input.version);
    requireAction(job, actor, 'enterResults');
    const definitions = job.parameters.map(parameterDto);
    const byKey = new Map(definitions.map((d, i) => [d.key, { ...d, id: job.parameters[i].id }]));
    const hasRows = definitions.some((d) => d.scope === 'ROW');
    if (!hasRows && input.rows.length) throw badRequest('This test has no result rows');

    const wanted = new Map<string, { parameterId: bigint; rowLabel: string | null; key: string; valueText: string | null; enteredVerdict: Verdict | null }>();
    const collect = (rowLabel: string | null, values: typeof input.common) => {
      for (const [key, entry] of Object.entries(values)) {
        const parameter = byKey.get(key);
        if (!parameter || (parameter.scope === 'COMMON') !== (rowLabel === null)) {
          throw badRequest(`"${key}" is not a ${rowLabel === null ? 'whole-test' : 'per-row'} value of this test`);
        }
        if (parameter.kind === 'CALCULATED') continue;
        const valueText = entry.value?.trim() || null;
        const enteredVerdict = parameter.kind === 'PASS_FAIL' || parameter.kind === 'OBSERVATION' ? entry.verdict ?? null : null;
        if (valueText === null && enteredVerdict === null) continue;
        wanted.set(`${parameter.id}|${rowLabel ?? ''}`, { parameterId: parameter.id, rowLabel, key, valueText, enteredVerdict });
      }
    };
    collect(null, input.common);
    for (const row of input.rows) collect(row.label, row.values);

    // The server calculates every figure; nothing calculated is taken from the browser.
    const result = evaluate(definitions, { common: input.common, rows: input.rows });
    const cellOf = (rowLabel: string | null, key: string) =>
      (rowLabel === null ? result.common : result.rows.find((r) => r.label === rowLabel)!.values)[key];
    // Calculated values are stored too, for printing and analysis.
    const calculatedRows = [null, ...input.rows.map((r) => r.label)];
    for (const rowLabel of calculatedRows) {
      for (const d of definitions.filter((x) => x.kind === 'CALCULATED' && (x.scope === 'COMMON') === (rowLabel === null))) {
        if (!cellOf(rowLabel, d.key).display) continue;
        const parameterId = byKey.get(d.key)!.id;
        wanted.set(`${parameterId}|${rowLabel ?? ''}`, { parameterId, rowLabel, key: d.key, valueText: null, enteredVerdict: null });
      }
    }

    const keyName = new Map(job.parameters.map((p) => [String(p.id), p.paramKey]));
    const existing = new Map(job.results.map((r) => [`${r.parameterId}|${r.rowLabel ?? ''}`, r]));
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    const label = (row: string | null, key: string) => (row === null ? key : `${row} / ${key}`);
    const shown = (value: string | null, entered: string | null) => [value, entered].filter(Boolean).join(' · ');

    for (const [cellKey, old] of existing) {
      if (wanted.has(cellKey)) continue;
      await db.testResult.update({ where: { id: old.id }, data: { deletedAt: new Date() } });
      before[label(old.rowLabel, keyName.get(String(old.parameterId))!)] = shown(old.displayValue, old.enteredVerdict);
    }
    for (const [cellKey, w] of wanted) {
      const cell = cellOf(w.rowLabel, w.key);
      const data = {
        valueText: w.valueText, enteredVerdict: w.enteredVerdict,
        displayValue: cell.display || null, verdict: cell.verdict,
      };
      const old = existing.get(cellKey);
      if (old && old.valueText === data.valueText && old.enteredVerdict === data.enteredVerdict
        && old.displayValue === data.displayValue && old.verdict === data.verdict) continue;
      if (old) {
        await db.testResult.update({ where: { id: old.id }, data: { ...data, enteredBy: BigInt(actor.id) } });
        before[label(w.rowLabel, w.key)] = shown(old.displayValue, old.enteredVerdict);
      } else {
        await db.testResult.create({
          data: { ...data, jobId: job.id, parameterId: w.parameterId, rowLabel: w.rowLabel, enteredBy: BigInt(actor.id) },
        });
      }
      after[label(w.rowLabel, w.key)] = shown(data.displayValue, data.enteredVerdict);
    }

    const rowLabels = input.rows.map((r) => r.label);
    await touch(db, job.id, { rowLabels, remarks: input.remarks || null });
    await refreshVerdict(db, id);
    await auditJob(db, meta, actor, 'UPDATE', job.id,
      { results: before, remarks: job.remarks, rows: job.rowLabels },
      { results: after, remarks: input.remarks || null, rows: rowLabels });
  }, { timeout: 60_000 });
}

export async function submit(actor: AuthUser, id: number, version: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id, version);
    requireAction(job, actor, 'submit');
    const { evaluation, verdict } = evaluateJob(job);
    const blockers = policy.submitBlockers(evaluation, verdict, job.remarks);
    if (blockers.length) throw badRequest(`Cannot submit: ${blockers.join('; ')}`);
    await touch(db, job.id, { status: 'SUBMITTED', verdict, submittedAt: new Date(), submittedBy: BigInt(actor.id) });
    await addEvent(db, job.id, actor, 'SUBMITTED', `Verdict: ${verdict}`);
    await resultEvent(db, actor.id, job, verdict);
    await auditJob(db, meta, actor, 'STATUS_CHANGE', job.id, { status: job.status },
      { status: 'SUBMITTED', verdict, input: storedInput(job) });
  });
}

export async function addLog(actor: AuthUser, id: number, input: z.output<typeof v.logSchema>, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id);
    requireAction(job, actor, 'enterResults');
    // startedAt is stored in UTC, so its date is never later than the Indian calendar day the test began.
    if (input.loggedOn < day(job.startedAt)!) {
      throw badRequest('The date is before the test was started');
    }
    const row = await db.testJobLog.create({
      data: {
        jobId: job.id, loggedOn: new Date(`${input.loggedOn}T00:00:00Z`),
        counter: input.counter === null ? null : BigInt(input.counter),
        condition: input.condition, remarks: input.remarks, createdBy: BigInt(actor.id),
      },
    });
    await touch(db, job.id);
    await refreshVerdict(db, id);
    await auditJob(db, meta, actor, 'CREATE', job.id, undefined, { checkPoint: Number(row.id), ...input });
  });
}

export async function removeLog(actor: AuthUser, id: number, logId: number, meta: RequestMeta) {
  await prisma.$transaction(async (db) => {
    const job = await lockJob(db, id);
    requireAction(job, actor, 'enterResults');
    const log = job.logs.find((l) => Number(l.id) === logId);
    if (!log) throw notFound('Check point');
    await db.testJobLog.update({ where: { id: log.id }, data: { deletedAt: new Date() } });
    await touch(db, job.id);
    await refreshVerdict(db, id);
    await auditJob(db, meta, actor, 'DELETE', job.id,
      { checkPoint: logId, loggedOn: day(log.loggedOn), condition: log.condition, remarks: log.remarks }, undefined);
  });
}
