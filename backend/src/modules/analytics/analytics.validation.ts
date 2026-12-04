import { z } from 'zod';
import { todayInIndia } from '../requests/requests.policy';
import { DATASETS, defaultPeriod, MAX_PERIOD_MONTHS, monthsIn } from './analytics.policy';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((s) => {
    const t = Date.parse(`${s}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s && s >= '2000-01-01' && s <= '2099-12-31';
  }, 'Enter a valid date');

const periodShape = { from: isoDate.optional(), to: isoDate.optional() };

/** Fills in missing dates and checks the order and length of the period. */
function toPeriod(input: { from?: string; to?: string }, ctx: z.RefinementCtx) {
  const to = input.to ?? todayInIndia();
  const from = input.from ?? defaultPeriod(to).from;
  const fail = (message: string) => {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message });
    return z.NEVER;
  };
  if (from > to) return fail('The start date is after the end date');
  if (monthsIn({ from, to }).length > MAX_PERIOD_MONTHS) return fail(`Choose a period of ${MAX_PERIOD_MONTHS} months or less`);
  return { from, to };
}

export const periodQuery = z.object(periodShape).transform(toPeriod);

export const EXPORT_FORMATS = ['xlsx', 'csv', 'pdf'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const exportParams = z.object({ dataset: z.enum(DATASETS) });
export const exportQuery = z.object({ ...periodShape, format: z.enum(EXPORT_FORMATS).default('xlsx') })
  .transform((v, ctx) => ({ format: v.format, period: toPeriod(v, ctx) }));
