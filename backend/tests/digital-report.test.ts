import test from 'node:test';
import assert from 'node:assert/strict';
import { reportActions, submitBlockers } from '../src/modules/reports/reports.policy';
import { createReportSchema, generateSchema } from '../src/modules/reports/reports.validation';
import { defaultStatement, fingerprint, stableJson } from '../src/modules/reports/digital/report-rules';
import { esc, limitOf, printDate, renderBody, renderFooter, renderHeader } from '../src/modules/reports/digital/report-html';
import { sampleData, sampleOptions } from './digital-report.fixture';

const manager = { id: 1, permissions: ['reports.prepare', 'reports.manage_all'] };
const facts = (source: string, status = 'DRAFT') =>
  ({ status, source, engineerId: 1, createdBy: 1, currentVersion: 1, everSubmitted: false });

test('manual reports take uploads and digital reports are generated', () => {
  const manual = reportActions(facts('MANUAL'), manager);
  const digital = reportActions(facts('DIGITAL'), manager);
  assert.deepEqual([manual.upload, manual.generate], [true, false]);
  assert.deepEqual([digital.upload, digital.generate], [false, true]);
  assert.equal(reportActions(facts('DIGITAL', 'UNDER_REVIEW'), manager).generate, false);
});

test('a digital report needs jobs and an up-to-date PDF', () => {
  const base = { source: 'DIGITAL', currentVersion: 1, conclusion: 'PASS', remarks: null,
    jobs: [{ jobNumber: 'TJ-1', status: 'SUBMITTED', verdict: 'PASS' }] };
  assert.deepEqual(submitBlockers({ ...base, pdfOutdated: false }), []);
  assert.match(submitBlockers({ ...base, pdfOutdated: true })[0], /Generate a new revision/);
  assert.match(submitBlockers({ ...base, currentVersion: 0 })[0], /Generate the PDF/);
  assert.match(submitBlockers({ ...base, jobs: [] })[0], /at least one test job/);
});

test('old manual input stays valid and defaults to a manual report', () => {
  const parsed = createReportSchema.parse({ sampleId: 1, engineerId: 1, title: 'Report', labReference: null, ulrNumber: null,
    reportDate: '2026-01-01', conclusion: null, remarks: null, jobIds: [], equipmentIds: [] });
  assert.deepEqual([parsed.source, parsed.includePhotos, parsed.statement], ['MANUAL', false, null]);
  assert.equal(generateSchema.parse({ version: 2 }).changeNote, '');
});

test('the default statement never claims compliance for a failure', () => {
  assert.match(defaultStatement('FAIL'), /does not comply/);
  assert.match(defaultStatement('PASS'), /tests listed in this report/);
  assert.doesNotMatch(defaultStatement('OBSERVATION'), /compl/);
});

test('the fingerprint ignores key order and notices any change', () => {
  assert.equal(stableJson({ b: 1, a: [2, { d: 3, c: null }] }), '{"a":[2,{"c":null,"d":3}],"b":1}');
  assert.equal(fingerprint(sampleData()), fingerprint(sampleData()));
  const changed = sampleData();
  changed.jobs[0].rows[0].values.v_in.display = '224.0';
  assert.notEqual(fingerprint(changed), fingerprint(sampleData()));
});

test('every value is escaped, so entered text cannot become HTML', () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  const data = sampleData();
  const attack = '<script>alert(1)</script><img src="http://example.com/x">';
  Object.assign(data, { title: attack, remarks: attack, customerDetails: attack, labReference: attack, ulrNumber: attack });
  data.jobs[0].testName = attack;
  data.jobs[0].rows[0].values.v_in.display = attack;
  data.equipment[0].name = attack;
  const html = renderBody(data, sampleOptions()) + renderHeader(data, sampleOptions()) + renderFooter(sampleOptions());
  assert.ok(!html.includes('<script') && !html.includes('src="http'));
});

test('the report numbers annexures in order and is marked not approved', () => {
  const html = renderBody(sampleData(), sampleOptions());
  assert.ok(html.indexOf('ANNEXURE 1') < html.indexOf('ANNEXURE 2') && !html.includes('ANNEXURE 3'));
  assert.ok(html.includes('NOT APPROVED') && html.includes('Annexures 1 to 2 form') && html.includes('End of Report'));
  const header = renderHeader(sampleData(), sampleOptions());
  assert.ok(header.includes('26K-59') && header.includes('Not issued'));
  assert.ok(renderFooter(sampleOptions()).includes('class="totalPages"'));
});

test('limits and dates are printed plainly', () => {
  const p = { key: 'a', name: 'A', clauseNo: null, specification: null, kind: 'NUMERIC', scope: 'ROW', unit: 'V', min: 1, max: 2 };
  assert.equal(limitOf(p), '1 to 2 V');
  assert.equal(limitOf({ ...p, min: null }), 'Max. 2 V');
  assert.equal(printDate('2026-11-30'), '30-11-2026');
  assert.equal(printDate(null), '--');
});

test('the internal and NABL print formats use the company header and footer', () => {
  const internal = sampleData();
  const nabl = { ...sampleData(), ulrNumber: 'ULR-SAMPLE-1', printFormat: 'NABL' as const };
  const branding = {
    ...sampleOptions().branding, logo: 'data:image/png;base64,AAAA', nablLogo: 'data:image/png;base64,BBBB',
    formatNo: 'F-TEST', amendment: '03 / internal', nablAmendment: '04 / nabl', nablNote: 'Invented NABL note.',
  };
  const options = { ...sampleOptions(), branding };

  const internalHead = renderHeader(internal, options);
  assert.match(internalHead, /Test Report/);
  assert.match(internalHead, /Address:- /);
  assert.match(internalHead, /AAAA/);
  assert.doesNotMatch(internalHead, /BBBB|ULR no\.-/);
  const internalFoot = renderFooter(options);
  assert.match(internalFoot, /Format no\. F-TEST/);
  assert.match(internalFoot, /Amend No\.\/ Date:- 03 \/ internal/);
  assert.doesNotMatch(internalFoot, /Invented NABL note|04 \/ nabl/);

  const nablHead = renderHeader(nabl, options);
  assert.match(nablHead, /AAAA/);
  assert.match(nablHead, /BBBB/);
  assert.match(nablHead, /ULR no\.- ULR-SAMPLE-1/);
  const nablFoot = renderFooter(options, 'NABL');
  assert.match(nablFoot, /Invented NABL note/);
  assert.match(nablFoot, /Amend No\.\/ Date:- 04 \/ nabl/);
  // Without its own amendment text the NABL footer uses the general one.
  assert.match(renderFooter({ ...options, branding: { ...branding, nablAmendment: '' } }, 'NABL'), /03 \/ internal/);
  // Texts saved before the NABL settings existed still print.
  const old = { ...branding, nablLogo: undefined, nablNote: undefined, nablAmendment: undefined };
  assert.doesNotMatch(renderHeader(nabl, { ...options, branding: old }), /BBBB/);
  assert.doesNotMatch(renderFooter({ ...options, branding: old }, 'NABL'), /undefined/);
});

test('the report body follows the company format', () => {
  const html = renderBody(sampleData(), sampleOptions());
  assert.match(html, /Test Result/);
  assert.match(html, /As in specification/);
  assert.match(html, /Observation Table/);
  assert.match(html, /\*\*\*End of Report\*\*\*/);
  assert.match(html, /class="brandmark">[A-Z]+</);
});

test('the print format is part of the data only for NABL, so earlier fingerprints stay valid', () => {
  assert.equal('printFormat' in sampleData(), false);
  assert.notEqual(fingerprint({ ...sampleData(), printFormat: 'NABL' }), fingerprint(sampleData()));
});

test('a NABL report cannot be submitted without a ULR number', () => {
  const base = { source: 'DIGITAL', currentVersion: 1, conclusion: 'PASS', remarks: null, pdfOutdated: false,
    jobs: [{ jobNumber: 'TJ-1', status: 'SUBMITTED', verdict: 'PASS' }] };
  assert.deepEqual(submitBlockers({ ...base, printFormat: 'INTERNAL', ulrNumber: null }), []);
  assert.match(submitBlockers({ ...base, printFormat: 'NABL', ulrNumber: ' ' })[0], /ULR number/);
  assert.deepEqual(submitBlockers({ ...base, printFormat: 'NABL', ulrNumber: 'ULR-1' }), []);
  assert.equal(createReportSchema.parse({ sampleId: 1, engineerId: 1, title: 'Report', labReference: null, ulrNumber: null,
    reportDate: '2026-01-01', conclusion: null, remarks: null, jobIds: [], equipmentIds: [] }).printFormat, 'INTERNAL');
  assert.equal(createReportSchema.safeParse({ sampleId: 1, engineerId: 1, title: 'Report', labReference: null, ulrNumber: null,
    reportDate: '2026-01-01', conclusion: null, remarks: null, jobIds: [], equipmentIds: [], printFormat: 'ISO' }).success, false);
});
