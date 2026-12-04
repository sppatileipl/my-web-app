import { z } from 'zod';
import { pageQuery } from '../../lib/http';
import { checkParameters, MAX_MAGNITUDE, PARAMETER_KINDS, PARAMETER_SCOPES, VERDICTS } from './evaluation';
import { FORMULA_FUNCTIONS, MAX_FORMULA_LENGTH } from './formula';

export const MAX_PARAMETERS = 60;
export const MAX_ROWS = 200;
export const STANDARD_BODIES = ['IS', 'IEC', 'ISO', 'ASTM', 'UL', 'CUSTOMER', 'OTHER'] as const;
export const LAYOUTS = ['TABLE', 'CHECKLIST', 'LOG'] as const;
export const TEMPLATE_STATUSES = ['DRAFT', 'ACTIVE', 'RETIRED'] as const;

const id = z.number().int().positive();
const text = (min: number, max: number, message: string) => z.string().trim().min(min, message).max(max);
/** Empty strings are stored as NULL. */
const optionalText = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const code = (max: number) =>
  z.string().trim().toUpperCase().min(2, 'Code is required').max(max)
    .regex(/^[A-Z0-9][A-Z0-9_./-]*$/, 'Use letters, numbers and - _ . /');
const status = z.enum(['ACTIVE', 'INACTIVE']);

export const standardSchema = z.object({
  // Standard numbers contain spaces and colons, for example "IEC 60309-1:2021".
  code: z.string().trim().min(2, 'Standard number is required').max(60),
  body: z.enum(STANDARD_BODIES), title: text(2, 250, 'Title is required'), edition: optionalText(40),
  customerId: id.nullable(), status,
}).strict().refine((v) => v.body === 'CUSTOMER' || v.customerId === null,
  { path: ['customerId'], message: 'Only a customer-specific standard has a customer' });

const limit = z.number().finite()
  .refine((v) => Math.abs(v) < MAX_MAGNITUDE, 'The number is too large')
  .refine((v) => Math.abs(v - Number(v.toFixed(6))) < 1e-9, 'At most 6 decimal places')
  .nullable();

export const parameterSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{0,29}$/, 'Small letters, numbers and _ ; start with a letter')
    .refine((v) => !(FORMULA_FUNCTIONS as readonly string[]).includes(v), 'This word is a formula function'),
  name: text(1, 200, 'Name is required'),
  clauseNo: optionalText(40),
  specification: optionalText(2000),
  /** Second "Specification" column of the test plan, for example duration or cycles per minute. */
  condition: optionalText(2000).default(null),
  kind: z.enum(PARAMETER_KINDS),
  scope: z.enum(PARAMETER_SCOPES),
  unit: optionalText(30),
  decimals: z.number().int().min(0).max(6).nullable(),
  min: limit,
  max: limit,
  nominal: limit,
  formula: optionalText(MAX_FORMULA_LENGTH),
  required: z.boolean(),
}).strict();

const defaultRows = z.array(z.string().trim().min(1).max(60)).max(MAX_ROWS)
  .refine((rows) => new Set(rows.map((r) => r.toLowerCase())).size === rows.length, 'Row labels must be different')
  .refine((rows) => rows.join('\n').length <= 2000, 'The row labels are too long together');

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date')
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Use a valid date');

const templateFields = {
  referenceStandard: optionalText(200).default(null),
  planDate: isoDate.nullable().default(null),
  noOfSamples: optionalText(200).default(null),
  preparedDesignation: optionalText(120).default(null),
  approvedDesignation: optionalText(120).default(null),
  name: text(2, 200, 'Name is required'),
  layout: z.enum(LAYOUTS),
  procedureText: optionalText(4000),
  acceptanceCriteria: optionalText(2000),
  rowHeading: text(1, 60, 'Give the row heading'),
  defaultRows,
  parameters: z.array(parameterSchema).max(MAX_PARAMETERS, `At most ${MAX_PARAMETERS} parameters`),
};

const parameterRules = (v: { parameters: z.output<typeof parameterSchema>[] }, ctx: z.RefinementCtx) => {
  for (const i of checkParameters(v.parameters)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['parameters', i.index, i.field], message: i.message });
  }
};

export const createTemplateSchema = z.object({ ...templateFields, code: code(30).regex(/^[A-Z0-9][A-Z0-9._-]*$/, 'Use letters, numbers and - _ .') })
  .strict().superRefine(parameterRules);
export const updateTemplateSchema = z.object({ ...templateFields, version: id }).strict().superRefine(parameterRules);
export const versionSchema = z.object({ version: id }).strict();
export const copySchema = z.object({ code: code(30).regex(/^[A-Z0-9][A-Z0-9._-]*$/, 'Use letters, numbers and - _ .'), name: text(2, 200, 'Name is required') }).strict();

const entries = z.record(
  z.string().regex(/^[a-z][a-z0-9_]{0,29}$/),
  z.object({ value: z.string().max(500).nullable().optional(), verdict: z.enum(VERDICTS).nullable().optional() }).strict(),
).refine((v) => Object.keys(v).length <= MAX_PARAMETERS, 'Too many values');

export const evaluateSchema = z.object({
  common: entries,
  rows: z.array(z.object({ label: z.string().trim().min(1).max(60), values: entries }).strict()).max(MAX_ROWS),
}).strict();

export const masterListQuery = pageQuery.extend({ status: status.optional(), sortBy: z.enum(['code', 'name']).default('code') });
export const templateListQuery = pageQuery.extend({
  status: z.enum(TEMPLATE_STATUSES).optional(),
  sortBy: z.enum(['code', 'name', 'updatedAt']).default('code'),
});

export const standardImportQuery = z.object({
  mode: z.enum(['skip', 'update']).default('skip'),
});
export const standardCommitQuery = standardImportQuery.extend({
  sha256: z.string().regex(/^[a-f0-9]{64}$/, 'Preview the file first'),
});
