import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditCell, auditDateRange, auditWhere, indiaDateTime } from '../src/modules/audit/audit.policy';
import { auditExportQuery, auditListQuery } from '../src/modules/audit/audit.validation';
import {
  checkValue, cleanText, reminderDays, REPORT_FIELDS, reportTexts, ReportTexts, SETTING_KEYS,
} from '../src/modules/settings/settings.policy';
import { settingsUpdateSchema } from '../src/modules/settings/settings.validation';
import { isPageRequest } from '../src/lib/page-request';
import { ROLES } from '../src/config/permissions';

test('audit dates are whole days in India', () => {
  assert.equal(auditDateRange(), undefined);
  const range = auditDateRange('2026-11-30', '2026-11-30')!;
  assert.equal(range.gte!.toISOString(), '2026-11-29T18:30:00.000Z');
  assert.equal(range.lte!.toISOString(), '2026-11-30T18:29:59.999Z');
  assert.equal(auditDateRange(undefined, '2026-01-01')!.gte, undefined);
});

test('audit filters and their validation', () => {
  const where = auditWhere({ action: '', entityType: 'samples', entityId: 5, userId: 2 });
  assert.equal(where.action, undefined);
  assert.equal(where.entityId, BigInt(5));
  assert.equal(auditListQuery.parse({}).sortDir, 'desc');
  assert.equal(auditExportQuery.parse({}).format, 'xlsx');
  for (const bad of [{ from: '2026-13-01' }, { to: '2026-02-30' }, { userId: '-1' }, { entityId: 'abc' }]) {
    assert.equal(auditListQuery.safeParse(bad).success, false, JSON.stringify(bad));
  }
  assert.equal(auditExportQuery.safeParse({ format: 'pdf' }).success, false);
});

test('audit export cells and times', () => {
  assert.equal(auditCell(null), '');
  assert.equal(auditCell({ a: 1 }), '{"a":1}');
  assert.ok(auditCell({ a: 'x'.repeat(100) }, 20).endsWith('[cut: see the audit trail screen]'));
  assert.equal(indiaDateTime(new Date('2026-11-30T20:00:00Z')), '2026-12-01 01:30:00 IST');
});

const defaults = Object.fromEntries(REPORT_FIELDS.map((f) => [f, `default ${f}`])) as unknown as ReportTexts;

test('setting values are checked and cleaned', () => {
  assert.equal(SETTING_KEYS.length, 13);
  assert.deepEqual(checkValue('report.companyName', '  A\n  B  '), { value: 'A B' });
  assert.deepEqual(checkValue('report.formatNo', ''), { value: '' });
  assert.ok('error' in checkValue('report.companyName', '   '));
  assert.ok('error' in checkValue('report.labName', 'x'.repeat(101)));
  assert.ok('error' in checkValue('report.address', 5));
  assert.ok('error' in checkValue('report.logo', 'x'));
  assert.deepEqual(checkValue('reminders.testDueDays', 0), { value: '0' });
  assert.deepEqual(checkValue('reminders.calibrationDueDays', '45'), { value: '45' });
  for (const bad of [0, 181, 1.5, '1e2', '', 'ten']) assert.ok('error' in checkValue('reminders.calibrationDueDays', bad), String(bad));
  assert.equal(cleanText('मराठी\tमजकूर'), 'मराठी मजकूर');
});

test('stored values replace defaults; invalid reminder values do not', () => {
  const texts = reportTexts(new Map([['report.formatNo', ''], ['report.labName', 'Lab']]), defaults);
  assert.equal(texts.formatNo, '');
  assert.equal(texts.labName, 'Lab');
  assert.equal(texts.address, 'default address');
  assert.deepEqual(reminderDays(new Map([['reminders.testDueDays', '3'], ['reminders.calibrationDueDays', '999']])),
    { testDueDays: 3, calibrationDueDays: 30, maintenanceDueDays: 7 });
});

test('settings request shape', () => {
  assert.ok(settingsUpdateSchema.safeParse({ values: { 'report.labName': 'L', 'reminders.testDueDays': null } }).success);
  for (const bad of [{}, { values: {} }, { values: { a: true } }, { values: { a: 'b' }, extra: 1 }]) {
    assert.equal(settingsUpdateSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test('only Super Admin gets settings by default', () => {
  assert.deepEqual(ROLES.filter((r) => (r.permissions as string[]).includes('settings.manage')).map((r) => r.code), ['SUPER_ADMIN']);
});

test('only page addresses return the application page', () => {
  for (const p of ['/', '/requests/5', '/audit']) assert.equal(isPageRequest('GET', p), true, p);
  for (const p of ['/api', '/api/v1/users', '/API/x', '/assets/app.js', '/favicon.ico']) assert.equal(isPageRequest('GET', p), false, p);
  assert.equal(isPageRequest('POST', '/requests'), false);
  assert.equal(isPageRequest('GET', '/apiary'), true);
});
