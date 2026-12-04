import { z } from 'zod';
import { pageQuery } from '../../lib/http';
import { isoDate } from '../equipment/equipment.validation';
import { todayInIndia } from '../requests/requests.policy';
import { CONCLUSIONS, MAX_REPORT_EQUIPMENT, MAX_REPORT_JOBS, PRINT_FORMATS, REPORT_STATUSES } from './reports.policy';

const id = z.number().int().positive();
const queryId = z.coerce.number().int().positive();
const optionalText = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const ids = (max: number, what: string) =>
  z.array(id).max(max).refine((v) => new Set(v).size === v.length, `The same ${what} is listed twice`);

const fields = {
  engineerId: id,
  title: z.string().trim().min(3, 'Enter the report title').max(200),
  labReference: optionalText(60),
  ulrNumber: optionalText(40),
  reportDate: isoDate.refine((v) => v <= todayInIndia(), 'The report date cannot be in the future'),
  conclusion: z.enum(CONCLUSIONS).nullable(),
  remarks: optionalText(2000),
  jobIds: ids(MAX_REPORT_JOBS, 'job'),
  equipmentIds: ids(MAX_REPORT_EQUIPMENT, 'equipment'),
  // Printed on digital reports. Blank values are filled from the request, sample and product where possible.
  customerDetails: optionalText(1000).default(null),
  productCode: optionalText(100).default(null),
  productGroup: optionalText(150).default(null),
  specification: optionalText(3000).default(null),
  environment: optionalText(500).default(null),
  statement: optionalText(2000).default(null),
  includePhotos: z.boolean().default(false),
  printFormat: z.enum(PRINT_FORMATS).default('INTERNAL'),
};

export const createReportSchema = z.object({
  ...fields, sampleId: id, source: z.enum(['MANUAL', 'DIGITAL']).default('MANUAL'),
}).strict();
export const updateReportSchema = z.object({ ...fields, version: id }).strict();
export const versionSchema = z.object({ version: id }).strict();
export const generateSchema = z.object({ changeNote: z.string().trim().max(500).default(''), version: id }).strict();
export const signSchema = z.object({ comment: z.string().trim().max(500).default(''), version: id }).strict();
/** Approving may also issue the report in the same step, for an approver who is allowed to issue. */
export const approveSchema = signSchema.extend({ issueNow: z.boolean().default(false) });
export const quickReportSchema = z.object({ jobId: id, printFormat: z.enum(PRINT_FORMATS).default('INTERNAL') }).strict();
export const reasonSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(500), version: id,
}).strict();
/** Text part of the multipart upload. The version arrives as text. */
export const revisionSchema = z.object({
  changeNote: z.string().trim().max(500).default(''), version: queryId,
}).strict();

export const reportListQuery = pageQuery.extend({
  status: z.enum(REPORT_STATUSES).optional(),
  conclusion: z.enum(CONCLUSIONS).optional(),
  sampleId: queryId.optional(),
  jobId: queryId.optional(),
  engineerId: queryId.optional(),
  mine: z.enum(['true', 'false']).default('false'),
  sortBy: z.enum(['reportNumber', 'reportDate', 'status']).default('reportNumber'),
});
export const issuedListQuery = pageQuery.extend({ requestId: queryId.optional() });
export const childParams = z.object({ id: queryId, childId: queryId });
