/** Invented report content used by the tests. Not a real test result. */
import { CellResult } from '../src/modules/testmaster/evaluation';
import { RenderOptions } from '../src/modules/reports/digital/report-html';
import { ReportData, ReportJobData, ReportParameter } from '../src/modules/reports/digital/report-types';

const cell = (display: string, verdict: CellResult['verdict'] = null): CellResult =>
  ({ display, number: Number(display) || null, qualifier: null, verdict, problem: null });
const parameter = (key: string, name: string, over: Partial<ReportParameter> = {}): ReportParameter =>
  ({ key, name, clauseNo: null, specification: null, kind: 'NUMERIC', scope: 'ROW', unit: null, min: null, max: null, ...over });

const job = (n: number, testName: string, over: Partial<ReportJobData>): ReportJobData => ({
  jobNumber: `TJ-SAMPLE-000${n}`, testName, templateCode: 'SAMPLE', templateRevision: 1, layout: 'TABLE',
  rowHeading: 'Phase', method: 'SAMPLE - Example method', standard: null, discipline: 'Electrical',
  engineerName: 'Sample Engineer', startedOn: '2026-11-18', endedOn: '2026-11-18', testMinutes: 45,
  acceptanceCriteria: 'Example criteria', verdict: 'PASS', remarks: null, calibrationLapsed: false,
  parameters: [], common: {}, rows: [], stats: [], logs: [], photos: [], ...over,
});

export const sampleData = (): ReportData => ({
  reportNumber: 'TR-2026-0001', labReference: '26K-59', ulrNumber: null, title: 'SAMPLE LAYOUT - Test report of EMI/RFI filter',
  reportDate: '2026-11-19', conclusion: 'PASS', statement: 'Invented sample text.', remarks: null,
  customerDetails: 'Sample Customer\nSample address', requestNumber: 'TL-SAMPLE', projectName: 'Sample project',
  productCode: 'SAMPLE-CODE', productGroup: 'Sample group', productName: 'Sample product', sampleCode: 'SMP-SAMPLE',
  sampleDescription: 'Invented sample for checking the layout', batchNumber: 'B-1', serialNumbers: null,
  quantity: '1 Nos', receivedOn: '2026-11-18', specification: 'Rated voltage: example\nRated current: example',
  environment: 'Temperature and humidity: example', engineerName: 'Sample Engineer',
  jobs: [
    job(1, 'Voltage and current (sample)', {
      parameters: [parameter('v_in', 'Input voltage', { unit: 'V', min: 200, max: 240 }), parameter('v_out', 'Output voltage', { unit: 'V' })],
      rows: ['R', 'Y', 'B'].map((label, i) => ({ label, verdict: 'PASS', values: {
        v_in: cell(`22${i + 3}.5`, 'PASS'), v_out: cell(`22${i + 3}.1`) } })),
      stats: [{ key: 'v_in', count: 3, average: 224.5, minimum: 223.5, maximum: 225.5, deviation: null, deviationPercent: null, excluded: 0 }],
    }),
    job(2, 'High voltage withstand (sample)', {
      layout: 'CHECKLIST', rowHeading: 'Sample No.',
      parameters: [parameter('hv', 'High voltage test', { clauseNo: '1', kind: 'PASS_FAIL', scope: 'COMMON', specification: 'Example requirement' })],
      common: { hv: cell('', 'PASS') },
      logs: [{ date: '2026-11-18', counter: 100, condition: 'OK', remarks: 'Invented check point' }],
    }),
  ],
  equipment: [{ equipmentCode: 'EQ-SAMPLE', name: 'Sample tester', make: 'Make', model: 'M1', serialNumber: 'S1',
    certificateNumber: 'CERT-SAMPLE', calibrationDueDate: '2027-01-01' }],
});

export const sampleOptions = (logo: string | null = null): RenderOptions => ({
  revisionLabel: 'Preview', photos: new Map(),
  branding: { companyName: 'ELCOM International PVT LTD', labName: 'Testing Laboratory', address: 'Sample address line',
    formatNo: '', amendment: '', disclaimer: 'Sample disclaimer text.', decisionRule: 'Sample decision rule.', logo },
});
