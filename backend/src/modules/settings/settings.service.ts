import { env } from '../../config/env';
import { prisma, Db } from '../../lib/prisma';
import { badRequest } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import {
  checkValue, reminderDays, REMINDER_RULES, REPORT_TEXT_RULES, ReportTexts, reportTexts, SETTING_KEYS,
} from './settings.policy';

/** Used while a setting has not been changed on the Settings page. */
const defaultTexts = (): ReportTexts => ({
  companyName: env.REPORT_COMPANY_NAME, labName: env.REPORT_LAB_NAME, address: env.REPORT_ADDRESS,
  formatNo: env.REPORT_FORMAT_NO, amendment: env.REPORT_AMENDMENT, disclaimer: env.REPORT_DISCLAIMER,
  decisionRule: env.REPORT_DECISION_RULE, nablCertificate: '', nablNote: '', nablAmendment: '',
});

async function stored(db: Db) {
  const rows = await db.systemSetting.findMany({ select: { settingKey: true, value: true } });
  return new Map<string, string>(rows.map((r) => [r.settingKey, r.value]));
}

export const loadReportTexts = async (db: Db = prisma) => reportTexts(await stored(db), defaultTexts());
export const loadReminderDays = async (db: Db = prisma) => reminderDays(await stored(db));

export async function listSettings() {
  const values = await stored(prisma);
  const texts = reportTexts(values, defaultTexts());
  const days = reminderDays(values);
  const rows = await prisma.systemSetting.findMany({ include: { updater: { select: { fullName: true } } } });
  const changed = new Map<string, { by: string; at: Date }>(
    rows.map((r) => [r.settingKey, { by: r.updater.fullName as string, at: r.updatedAt as Date }]));
  return SETTING_KEYS.map((key) => {
    const [group, field] = key.split('.');
    const isText = group === 'report';
    return {
      key,
      value: isText ? texts[field as keyof ReportTexts] : days[field as keyof typeof days],
      isDefault: !values.has(key),
      rules: isText ? REPORT_TEXT_RULES[field as keyof ReportTexts] : REMINDER_RULES[field as keyof typeof days],
      changedBy: changed.get(key)?.by ?? null,
      changedAt: changed.get(key)?.at ?? null,
    };
  });
}

/** `null` returns a setting to its default. All values are checked before any is saved. */
export async function updateSettings(actor: AuthUser, input: Record<string, string | number | null>, meta: RequestMeta) {
  const problems: { field: string; message: string }[] = [];
  const changes: { key: string; value: string | null }[] = [];
  for (const [key, raw] of Object.entries(input)) {
    if (!SETTING_KEYS.includes(key)) {
      problems.push({ field: key, message: 'Unknown setting' });
    } else if (raw === null) {
      changes.push({ key, value: null });
    } else {
      const checked = checkValue(key, raw);
      if ('error' in checked) problems.push({ field: key, message: checked.error });
      else changes.push({ key, value: checked.value });
    }
  }
  if (problems.length) throw badRequest('Some settings are not valid', problems);

  await prisma.$transaction(async (db) => {
    const before = await stored(db);
    const oldValue: Record<string, string | null> = {};
    const newValue: Record<string, string | null> = {};
    for (const { key, value } of changes) {
      const old = before.get(key) ?? null;
      if (old === value) continue;
      oldValue[key] = old;
      newValue[key] = value;
      if (value === null) {
        await db.systemSetting.deleteMany({ where: { settingKey: key } });
      } else {
        await db.systemSetting.upsert({
          where: { settingKey: key },
          update: { value, updatedBy: BigInt(actor.id) },
          create: { settingKey: key, value, updatedBy: BigInt(actor.id) },
        });
      }
    }
    if (Object.keys(newValue).length) {
      // In the audit trail, an empty (null) value means the default.
      await writeAudit(db, meta, { userId: actor.id, action: 'UPDATE', entityType: 'system_settings', oldValue, newValue });
    }
  });
}
