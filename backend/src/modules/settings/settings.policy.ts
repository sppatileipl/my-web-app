/** Which settings exist and which values they accept. Pure rules, with no database code. */
import { CALIBRATION_DUE_DAYS, MAINTENANCE_DUE_DAYS, TEST_DUE_DAYS } from '../notifications/notifications.policy';

export interface ReportTexts {
  companyName: string; labName: string; address: string; formatNo: string; amendment: string;
  disclaimer: string; decisionRule: string;
  /** Used by the NABL print format. Reports and snapshots made before these existed have neither. */
  nablCertificate: string; nablNote: string;
  /** Amendment number and date of the NABL format; the general amendment text is used when it is empty. */
  nablAmendment: string;
}
export interface ReminderDays { testDueDays: number; calibrationDueDays: number; maintenanceDueDays: number }

export const REPORT_TEXT_RULES: Record<keyof ReportTexts, { max: number; required: boolean }> = {
  companyName: { max: 150, required: true },
  labName: { max: 100, required: true },
  address: { max: 300, required: true },
  formatNo: { max: 60, required: false },
  amendment: { max: 60, required: false },
  disclaimer: { max: 1000, required: true },
  decisionRule: { max: 1000, required: true },
  nablCertificate: { max: 60, required: false },
  nablNote: { max: 1000, required: false },
  nablAmendment: { max: 60, required: false },
};

export const REMINDER_RULES: Record<keyof ReminderDays, { min: number; max: number; fallback: number }> = {
  testDueDays: { min: 0, max: 30, fallback: TEST_DUE_DAYS },
  calibrationDueDays: { min: 1, max: 180, fallback: CALIBRATION_DUE_DAYS },
  maintenanceDueDays: { min: 1, max: 90, fallback: MAINTENANCE_DUE_DAYS },
};

export const REPORT_FIELDS = Object.keys(REPORT_TEXT_RULES) as (keyof ReportTexts)[];
export const REMINDER_FIELDS = Object.keys(REMINDER_RULES) as (keyof ReminderDays)[];

export const SETTING_KEYS = [
  ...REPORT_FIELDS.map((f) => `report.${f}`),
  ...REMINDER_FIELDS.map((f) => `reminders.${f}`),
];

/** Line breaks and other control characters have no place in a report heading or note. */
export const cleanText = (s: string) => s.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/ {2,}/g, ' ').trim();

/** The cleaned value as stored, or the reason it is not allowed. */
export function checkValue(key: string, value: string | number): { value: string } | { error: string } {
  const [group, field] = key.split('.');
  if (!SETTING_KEYS.includes(key)) return { error: 'Unknown setting' };
  if (group === 'reminders') {
    const rule = REMINDER_RULES[field as keyof ReminderDays];
    const n = typeof value === 'number' ? value : /^\d+$/.test(value.trim()) ? Number(value) : NaN;
    return Number.isInteger(n) && n >= rule.min && n <= rule.max
      ? { value: String(n) }
      : { error: `Enter a whole number from ${rule.min} to ${rule.max}` };
  }
  if (typeof value !== 'string') return { error: 'Enter text' };
  const rule = REPORT_TEXT_RULES[field as keyof ReportTexts];
  const text = cleanText(value);
  if (rule.required && !text) return { error: 'This cannot be empty' };
  return text.length <= rule.max ? { value: text } : { error: `At most ${rule.max} characters` };
}

export function reportTexts(stored: ReadonlyMap<string, string>, defaults: ReportTexts): ReportTexts {
  return Object.fromEntries(REPORT_FIELDS.map((f) => [f, stored.get(`report.${f}`) ?? defaults[f]])) as unknown as ReportTexts;
}

/** A stored value that is no longer valid falls back to the default. */
export function reminderDays(stored: ReadonlyMap<string, string>): ReminderDays {
  return Object.fromEntries(REMINDER_FIELDS.map((f) => {
    const raw = stored.get(`reminders.${f}`);
    const checked = raw === undefined ? null : checkValue(`reminders.${f}`, raw);
    return [f, checked && 'value' in checked ? Number(checked.value) : REMINDER_RULES[f].fallback];
  })) as unknown as ReminderDays;
}
