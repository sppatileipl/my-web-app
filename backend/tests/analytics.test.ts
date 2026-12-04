import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import {
  byDepartment, canExport, canSeeLabAnalytics, defaultPeriod, isDelayed, median, monthsIn, overlapHours,
  requestStage, resultTrend, turnaroundSummary, utilization, workload,
} from '../src/modules/analytics/analytics.policy';
import { columnName, crc32, excelDate, Table, toCsv, toHtml, toXlsx } from '../src/modules/analytics/table-export';
import { exportQuery, periodQuery } from '../src/modules/analytics/analytics.validation';
import { ROLES } from '../src/config/permissions';

const progress = (status: string, jobs: [string, number][] = [], reports: [string, number][] = []) => requestStage({
  status, requiredDate: '2026-01-01',
  jobs: jobs.map(([s, sampleId]) => ({ status: s, sampleId })),
  reports: reports.map(([s, sampleId]) => ({ status: s, sampleId })),
});

test('request progress is read from jobs and reports', () => {
  assert.equal(progress('DRAFT'), null);
  assert.equal(progress('CANCELLED'), null);
  assert.equal(progress('REJECTED'), 'REJECTED');
  for (const s of ['PENDING_APPROVAL', 'SENT_BACK', 'SUBMITTED_TO_LAB']) assert.equal(progress(s), 'PENDING');
  assert.equal(progress('SAMPLE_RECEIVED'), 'IN_PROGRESS');
  assert.equal(progress('SAMPLE_RECEIVED', [['SUBMITTED', 1]], [['ISSUED', 1]]), 'COMPLETED');
  assert.equal(progress('SAMPLE_RECEIVED', [['SUBMITTED', 1], ['CANCELLED', 2]], [['ISSUED', 1], ['CANCELLED', 2]]), 'COMPLETED');
  // An open job, an unfinished report, or a sample with results but no report keeps it in progress.
  assert.equal(progress('SAMPLE_RECEIVED', [['SCHEDULED', 2]], [['ISSUED', 1]]), 'IN_PROGRESS');
  assert.equal(progress('SAMPLE_RECEIVED', [], [['ISSUED', 1], ['REVISED', 1]]), 'IN_PROGRESS');
  assert.equal(progress('SAMPLE_RECEIVED', [['SUBMITTED', 1], ['SUBMITTED', 2]], [['ISSUED', 1]]), 'IN_PROGRESS');
});

test('delayed means past the required date and not finished', () => {
  assert.equal(isDelayed('PENDING', '2026-01-01', '2026-01-02'), true);
  assert.equal(isDelayed('IN_PROGRESS', '2026-01-02', '2026-01-02'), false);
  assert.equal(isDelayed('COMPLETED', '2026-01-01', '2026-02-01'), false);
  assert.equal(isDelayed('REJECTED', '2026-01-01', '2026-02-01'), false);
});

test('departments are counted and sorted by number of requests', () => {
  const rows = byDepartment([
    { department: 'QA', stage: 'PENDING', delayed: true },
    { department: 'R&D', stage: 'COMPLETED', delayed: false },
    { department: 'R&D', stage: 'IN_PROGRESS', delayed: false },
  ]);
  assert.deepEqual(rows[0], { department: 'R&D', total: 2, pending: 0, inProgress: 1, completed: 1, rejected: 0, delayed: 0 });
  assert.equal(rows[1].delayed, 1);
});

test('periods and months', () => {
  assert.deepEqual(defaultPeriod('2026-11-30'), { from: '2025-12-01', to: '2026-11-30' });
  assert.deepEqual(defaultPeriod('2026-03-31', 6), { from: '2025-10-01', to: '2026-03-31' });
  assert.deepEqual(monthsIn({ from: '2025-11-15', to: '2026-02-01' }), ['2025-11', '2025-12', '2026-01', '2026-02']);
});

test('period validation', () => {
  assert.deepEqual(periodQuery.parse({ from: '2026-01-01', to: '2026-02-01' }), { from: '2026-01-01', to: '2026-02-01' });
  assert.equal(periodQuery.parse({ to: '2026-11-30' }).from, '2025-12-01');
  for (const bad of [
    { from: '2026-02-30', to: '2026-03-01' }, { from: '2026-03-02', to: '2026-03-01' },
    { from: '2019-01-01', to: '2026-01-01' }, { from: 'yesterday' }, { to: '1899-01-01' },
  ]) assert.equal(periodQuery.safeParse(bad).success, false, JSON.stringify(bad));
  assert.equal(exportQuery.parse({}).format, 'xlsx');
  assert.equal(exportQuery.safeParse({ format: 'exe' }).success, false);
});

test('result trend splits submitted results into failed and other', () => {
  assert.deepEqual(resultTrend([
    { submittedOn: '2026-01-05', verdict: 'FAIL' }, { submittedOn: '2026-01-06', verdict: 'PASS' },
    { submittedOn: '2026-01-07', verdict: 'OBSERVATION' }, { submittedOn: '2025-12-31', verdict: 'FAIL' },
  ], ['2026-01', '2026-02']), [
    { month: '2026-01', failed: 1, other: 2, total: 3 }, { month: '2026-02', failed: 0, other: 0, total: 0 },
  ]);
});

test('workload does not count an overdue job twice', () => {
  const job = (engineer: string, status: string, plannedEnd: string, submittedOn: string | null = null) =>
    ({ engineer, status, plannedEnd, submittedOn });
  const rows = workload([
    job('A', 'SCHEDULED', '2026-01-09'), job('A', 'IN_PROGRESS', '2026-01-10'), job('A', 'SCHEDULED', '2026-01-20'),
    job('A', 'SUBMITTED', '2026-01-01', '2026-01-02'), job('A', 'SUBMITTED', '2025-01-01', '2025-01-02'),
    job('B', 'CANCELLED', '2026-01-01'),
  ], { from: '2026-01-01', to: '2026-01-31' }, '2026-01-10');
  assert.deepEqual(rows, [{ engineer: 'A', scheduled: 1, inProgress: 1, overdue: 1, open: 3, submitted: 1 }]);
});

test('timer hours are limited to the period and to now', () => {
  const at = (s: string) => new Date(`2026-01-${s}:00:00Z`);
  const now = at('10T12');
  assert.equal(overlapHours(at('01T00'), at('01T05'), at('01T02'), at('31T00'), now), 3);
  assert.equal(overlapHours(at('10T10'), null, at('01T00'), at('31T00'), now), 2);
  assert.equal(overlapHours(at('01T00'), at('01T05'), at('02T00'), at('31T00'), now), 0);
});

test('equipment utilization counts planned or timed jobs', () => {
  const period = { from: '2026-02-01', to: '2026-02-28' };
  const job = (plannedStart: string, plannedEnd: string, hours = 0) => ({ plannedStart, plannedEnd, hours });
  assert.deepEqual(utilization([
    { code: 'EQ-2', name: 'Idle', jobs: [job('2026-01-01', '2026-01-31')] },
    { code: 'EQ-1', name: 'Used', jobs: [job('2026-01-30', '2026-02-02', 1.25), job('2026-01-01', '2026-01-02', 2), job('2026-02-10', '2026-02-11')] },
  ], period), [{ code: 'EQ-1', name: 'Used', jobs: 3, hours: 3.3 }, { code: 'EQ-2', name: 'Idle', jobs: 0, hours: 0 }]);
});

test('turnaround time', () => {
  assert.equal(median([]), null);
  assert.equal(median([5, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  const s = turnaroundSummary([
    { submittedOn: '2026-01-01', sampleReceivedOn: '2026-01-03', issuedOn: '2026-01-11', requiredDate: '2026-01-11' },
    { submittedOn: '2026-01-01', sampleReceivedOn: '2026-01-02', issuedOn: '2026-01-05', requiredDate: '2026-01-04' },
  ], ['2026-01', '2026-02']);
  assert.equal(s.averageTotalDays, 7);
  assert.equal(s.medianLabDays, 5.5);
  assert.equal(s.onTimePercent, 50);
  assert.deepEqual(s.monthly[1], { month: '2026-02', count: 0, totalDays: null, labDays: null });
  assert.equal(turnaroundSummary([], []).onTimePercent, null);
});

test('only laboratory-wide roles see analytics; departments may export their request register', () => {
  const role = (code: string) => ({ permissions: ROLES.find((r) => r.code === code)!.permissions as string[] });
  for (const code of ['SUPER_ADMIN', 'LAB_MANAGER', 'AUDITOR']) assert.equal(canSeeLabAnalytics(role(code)), true, code);
  for (const code of ['LAB_ENGINEER', 'DEPT_REQUESTER', 'DEPT_HEAD']) assert.equal(canSeeLabAnalytics(role(code)), false, code);
  assert.equal(canExport(role('DEPT_HEAD'), 'requests'), true);
  assert.equal(canExport(role('DEPT_HEAD'), 'departments'), false);
  assert.equal(canExport(role('DEPT_REQUESTER'), 'jobs'), false);
  assert.equal(canSeeLabAnalytics({ permissions: ['analytics.view', 'requests.view_department'] }), false);
});

const table: Table = {
  title: 'Failed tests', subtitle: 'Period <all>',
  columns: [{ header: 'Name', type: 'text' }, { header: 'Date', type: 'date' }, { header: 'Count', type: 'number' }],
  rows: [['=HYPERLINK("x")', '2026-01-31', -5], ['मराठी & <b> "q"\u0001', null, 0]],
};

test('CSV quotes cells and neutralises formulas but keeps negative numbers', () => {
  const csv = toCsv(table).toString('utf8');
  assert.ok(csv.startsWith('\uFEFF"Name","Date","Count"\r\n'));
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")","2026-01-31","-5"'));
});

/** Reads the entries of the ZIP written by toXlsx and checks each checksum. */
function unzip(data: Buffer) {
  const out = new Map<string, string>();
  let at = 0;
  while (data.readUInt32LE(at) === 0x04034b50) {
    const size = data.readUInt32LE(at + 18);
    const nameLength = data.readUInt16LE(at + 26);
    const name = data.subarray(at + 30, at + 30 + nameLength).toString();
    const body = inflateRawSync(data.subarray(at + 30 + nameLength, at + 30 + nameLength + size));
    assert.equal(crc32(body), data.readUInt32LE(at + 14), name);
    out.set(name, body.toString('utf8'));
    at += 30 + nameLength + size;
  }
  return out;
}

test('Excel file stores text as text, dates as dates and numbers as numbers', () => {
  assert.equal(columnName(0), 'A');
  assert.equal(columnName(27), 'AB');
  assert.equal(excelDate('2026-01-31'), 46053);
  const files = unzip(toXlsx(table));
  assert.equal(files.size, 6);
  const sheet = files.get('xl/worksheets/sheet1.xml')!;
  assert.ok(sheet.includes('<c r="A2" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;x&quot;)</t>'));
  assert.ok(!sheet.includes('<f>'));
  assert.ok(sheet.includes('<c r="B2" s="1"><v>46053</v></c>'));
  assert.ok(sheet.includes('<c r="C2"><v>-5</v></c>'));
  assert.ok(sheet.includes('मराठी &amp; &lt;b&gt;'));
  assert.ok(!sheet.includes('\u0001'));
});

test('printable table escapes text', () => {
  const html = toHtml(table, 'A & B');
  assert.ok(html.includes('A &amp; B · Period &lt;all&gt;'));
  assert.ok(html.includes('31-01-2026'));
  assert.ok(!html.includes('<b>'));
  assert.ok(toHtml({ ...table, rows: [['x'.repeat(40), null, 1]] }, 'A').includes('class="text long"'));
});
