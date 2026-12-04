import test from 'node:test';
import assert from 'node:assert/strict';
import { quickConclusion, quickRemarks, quickTitle } from '../src/modules/reports/quick.rules';
import { approveSchema, quickReportSchema } from '../src/modules/reports/reports.validation';

const job = (jobNumber: string, verdict: 'PASS' | 'FAIL' | 'OBSERVATION' | 'NA' | null, remarks: string | null = null, testName = 'Test') =>
  ({ jobNumber, testName, verdict, remarks });

test('the title joins the product and the distinct test names and never exceeds 200 characters', () => {
  assert.equal(quickTitle('Rotary switch', [{ testName: 'Overload' }, { testName: 'Overload' }, { testName: 'Dielectric' }]),
    'Rotary switch - Overload, Dielectric');
  assert.ok(quickTitle('P', Array.from({ length: 40 }, (_, i) => ({ testName: `Very long test name number ${i}` }))).length <= 200);
});

test('the conclusion follows the worst verdict and is empty while a job has no verdict', () => {
  assert.equal(quickConclusion([job('a', 'PASS'), job('b', 'FAIL')]), 'FAIL');
  assert.equal(quickConclusion([job('a', 'PASS'), job('b', 'OBSERVATION')]), 'OBSERVATION');
  assert.equal(quickConclusion([job('a', 'PASS'), job('b', 'NA')]), 'PASS');
  assert.equal(quickConclusion([job('a', 'NA')]), 'NA');
  assert.equal(quickConclusion([job('a', 'PASS'), job('b', null)]), null);
});

test('remarks come only from failed or observed tests', () => {
  assert.equal(quickRemarks([job('a', 'PASS', 'fine')]), null);
  assert.equal(quickRemarks([job('a', 'FAIL', ' Contact resistance too high ')]), 'Contact resistance too high');
  assert.equal(quickRemarks([job('TJ-1', 'FAIL', 'x1'), job('TJ-2', 'OBSERVATION', 'x2'), job('TJ-3', 'PASS', 'x3')]),
    'TJ-1: x1\nTJ-2: x2');
  assert.equal(quickRemarks([job('a', 'FAIL', null)]), null);
});

test('the quick report and approve requests accept only the known fields', () => {
  assert.deepEqual(quickReportSchema.parse({ jobId: 3 }), { jobId: 3, printFormat: 'INTERNAL' });
  assert.equal(quickReportSchema.safeParse({ jobId: 3, printFormat: 'ISO' }).success, false);
  assert.equal(quickReportSchema.safeParse({ jobId: 3, sampleId: 1 }).success, false);
  assert.equal(approveSchema.parse({ version: 4 }).issueNow, false);
  assert.equal(approveSchema.parse({ version: 4, issueNow: true }).issueNow, true);
  assert.equal(approveSchema.safeParse({ version: 4, extra: 1 }).success, false);
});
