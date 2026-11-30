/**
 * HTML of a digital report. Pure code. Every value from the database goes through `esc`,
 * because the text is rendered by a browser engine.
 */
import { CellResult } from '../../testmaster/evaluation';
import { ReportData, ReportJobData, ReportParameter } from './report-types';

export interface ReportBranding {
  companyName: string; labName: string; address: string; formatNo: string; amendment: string;
  disclaimer: string; decisionRule: string; logo: string | null;
}
export interface RenderOptions {
  branding: ReportBranding;
  /** Printed in the page header, for example "Revision 2" or "Preview". */
  revisionLabel: string;
  /** Data URIs by attachment id. */
  photos: Map<number, string>;
}

export const esc = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const text = (value: unknown) => esc(value).replace(/\r?\n/g, '<br>');
export const printDate = (iso: string | null) => (iso ? iso.split('-').reverse().join('-') : '--');

const VERDICT: Record<string, string> = { PASS: 'Pass', FAIL: 'Fail', OBSERVATION: 'Observation', NA: 'Not applicable' };
const verdictText = (v: string | null) => (v ? VERDICT[v] ?? v : '--');
const verdictCell = (v: string | null) => `<td class="c ${v === 'FAIL' ? 'fail' : ''}">${esc(verdictText(v))}</td>`;

export function limitOf(p: ReportParameter): string {
  const unit = p.unit ? ` ${p.unit}` : '';
  if (p.min !== null && p.max !== null) return `${p.min} to ${p.max}${unit}`;
  if (p.min !== null) return `Min. ${p.min}${unit}`;
  if (p.max !== null) return `Max. ${p.max}${unit}`;
  return '';
}

const requirement = (p: ReportParameter) =>
  [p.specification ? text(p.specification) : '', esc(limitOf(p))].filter(Boolean).join('<br>') || '--';
const observed = (c: CellResult | undefined) => (c?.display ? text(c.display) : '--');
const heading = (p: ReportParameter) =>
  `${esc(p.name)}${p.unit ? ` (${esc(p.unit)})` : ''}`;

const table = (head: string[], rows: string[], css = '') =>
  `<table class="${css}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

/** One list of parameter, requirement, observation and result. */
function listTable(parameters: ReportParameter[], cells: Record<string, CellResult>) {
  return table(['Clause', 'Parameter', 'Requirement / limit', 'Observation', 'Result'], parameters.map((p) =>
    `<tr><td class="c">${esc(p.clauseNo ?? '--')}</td><td>${esc(p.name)}</td><td>${requirement(p)}</td>`
    + `<td>${observed(cells[p.key])}</td>${verdictCell(cells[p.key]?.verdict ?? null)}</tr>`));
}

const MAX_COLUMNS = 6;

function rowTables(job: ReportJobData, parameters: ReportParameter[]) {
  if (!parameters.length || !job.rows.length) return '';
  const limits = parameters.filter((p) => limitOf(p) || p.specification);
  const limitList = limits.length
    ? `<h4>Requirements</h4>${table(['Parameter', 'Requirement / limit'],
      limits.map((p) => `<tr><td>${heading(p)}</td><td>${requirement(p)}</td></tr>`))}`
    : '';
  // Wide tests are split into several tables, so that no column is cut off.
  const parts: ReportParameter[][] = [];
  for (let i = 0; i < parameters.length; i += MAX_COLUMNS) parts.push(parameters.slice(i, i + MAX_COLUMNS));
  const observations = parts.map((part, index) => {
    const last = index === parts.length - 1;
    return (index ? '<h4>Observations (continued)</h4>' : '') + table(
      [esc(job.rowHeading), ...part.map(heading), ...(last ? ['Result'] : [])],
      job.rows.map((r) => `<tr><td class="c">${esc(r.label)}</td>`
        + part.map((p) => {
          const cell = r.values[p.key];
          const failed = cell?.verdict === 'FAIL' ? ' fail' : '';
          // A pass/fail reading has no separate value to print.
          const shown = cell?.display ? observed(cell) : esc(verdictText(cell?.verdict ?? null));
          return `<td class="c${failed}">${shown}</td>`;
        }).join('')
        + (last ? verdictCell(r.verdict) : '') + '</tr>'));
  }).join('');
  return limitList + '<h4>Observations</h4>' + observations;
}

function annexure(job: ReportJobData, number: number, photos: Map<number, string>) {
  const common = job.parameters.filter((p) => p.scope === 'COMMON');
  let perRow = job.parameters.filter((p) => p.scope === 'ROW');
  let body = '';
  if (common.length) body += listTable(common, job.common);
  if (job.layout === 'CHECKLIST' && job.rows.length === 1) {
    body += listTable(perRow, job.rows[0].values);
    perRow = [];
  }
  body += rowTables(job, perRow);

  if (job.stats.length) {
    const name = (key: string) => job.parameters.find((p) => p.key === key)?.name ?? key;
    body += '<h4>Summary of readings</h4>' + table(
      ['Parameter', 'Count', 'Average', 'Minimum', 'Maximum', 'Deviation', 'Not averaged'],
      job.stats.map((s) => `<tr><td>${esc(name(s.key))}</td>`
        + [s.count, s.average, s.minimum, s.maximum, s.deviation ?? '--', s.excluded]
          .map((v) => `<td class="c">${esc(v)}</td>`).join('') + '</tr>'));
  }
  if (job.logs.length) {
    const condition: Record<string, string> = { OK: 'OK', NOT_OK: 'Not OK', INFO: 'Information' };
    body += '<h4>Check points during the test</h4>' + table(['Date', 'Cycle count / reading', 'Condition', 'Observation'],
      job.logs.map((l) => `<tr><td class="c">${printDate(l.date)}</td><td class="c">${esc(l.counter ?? '--')}</td>`
        + `<td class="c${l.condition === 'NOT_OK' ? ' fail' : ''}">${esc(condition[l.condition] ?? l.condition)}</td>`
        + `<td>${text(l.remarks)}</td></tr>`));
  }
  const pictures = job.photos.filter((p) => photos.has(p.id));
  if (pictures.length) {
    body += '<h4>Photographs</h4><div class="photos">' + pictures.map((p) =>
      `<figure><img src="${esc(photos.get(p.id))}" alt=""><figcaption>${esc(p.name)}</figcaption></figure>`).join('') + '</div>';
  }

  const facts: [string, string][] = [
    ['Job number', esc(job.jobNumber)], ['Test method', esc(job.method)], ['Standard', esc(job.standard ?? '--')],
    ['Test dates', `${printDate(job.startedOn)} to ${printDate(job.endedOn)}`], ['Tested by', esc(job.engineerName)],
    ...(job.acceptanceCriteria ? [['Acceptance criteria', text(job.acceptanceCriteria)] as [string, string]] : []),
  ];
  return `<section class="annexure"><h2>ANNEXURE ${number}</h2><h3>Test: ${esc(job.testName)}</h3>`
    + `<table class="facts">${facts.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>${body}`
    + (job.calibrationLapsed ? '<p class="fail">Calibration of equipment lapsed during this test.</p>' : '')
    + (job.remarks ? `<p><b>Remarks:</b> ${text(job.remarks)}</p>` : '')
    + `<p class="result"><b>Result:</b> <span class="${job.verdict === 'FAIL' ? 'fail' : ''}">${esc(verdictText(job.verdict))}</span></p></section>`;
}

const unique = (values: (string | null)[]) => [...new Set(values.filter(Boolean))].join('; ') || '--';

export function renderBody(data: ReportData, options: RenderOptions): string {
  const starts = data.jobs.flatMap((j) => (j.startedOn ? [j.startedOn] : [])).sort();
  const ends = data.jobs.flatMap((j) => (j.endedOn ? [j.endedOn] : [])).sort();
  const performed = starts.length ? `${printDate(starts[0])} to ${printDate(ends[ends.length - 1] ?? null)}` : '--';
  const items = [
    data.sampleCode, data.batchNumber ? `Batch/Lot: ${data.batchNumber}` : null,
    data.serialNumbers ? `Serial: ${data.serialNumbers}` : null,
  ].filter(Boolean).join(', ');
  const details: [string, string][] = [
    ['Customer name and address', text(data.customerDetails)],
    ['Product code / part code', esc(data.productCode)],
    ['Description', `${text(data.sampleDescription)}<br>${esc(data.productName)}`],
    ['Identification of test items', esc(items)],
    ['Number of samples', esc(data.quantity)],
    ['Test request / project', `${esc(data.requestNumber)} / ${esc(data.projectName)}`],
    ['Method of test', esc(unique(data.jobs.map((j) => j.method)))],
    ['Standard', esc(unique(data.jobs.map((j) => j.standard)))],
    ['Discipline', esc(unique(data.jobs.map((j) => j.discipline)))],
    ['Group', esc(data.productGroup ?? '--')],
    ['Date of receipt of the test items', printDate(data.receivedOn)],
    ['Date(s) of performance of test', performed],
    ...(data.environment ? [['Environmental conditions', text(data.environment)] as [string, string]] : []),
    ['Statement of conformity', `<b>${text(data.statement)}</b>`],
  ];
  const summary = table(['Sr. No.', 'Test name', 'Result', 'Details'], data.jobs.map((j, i) =>
    `<tr><td class="c">${i + 1}</td><td>${esc(j.testName)}</td>${verdictCell(j.verdict)}<td class="c">Annexure ${i + 1}</td></tr>`));
  const equipment = data.equipment.length
    ? '<h3>Test equipment used</h3>' + table(
      ['Equipment ID', 'Name', 'Make / model', 'Serial no.', 'Calibration certificate', 'Valid up to'],
      data.equipment.map((m) => `<tr><td>${esc(m.equipmentCode)}</td><td>${esc(m.name)}</td>`
        + `<td>${esc(m.make)} / ${esc(m.model)}</td><td>${esc(m.serialNumber)}</td>`
        + `<td>${esc(m.certificateNumber ?? '--')}</td><td class="c">${printDate(m.calibrationDueDate)}</td></tr>`), 'small')
    : '';
  const annexureNote = data.jobs.length === 1
    ? 'Annexure 1 forms an integral part of this test report.'
    : `Annexures 1 to ${data.jobs.length} form an integral part of this test report.`;
  const signatures = table(['Tested by', 'Reviewed by', 'Authorized by'], [
    `<tr class="sign"><td>${esc(unique(data.jobs.map((j) => j.engineerName)))}</td><td>Pending</td><td>Pending</td></tr>`,
  ], 'signatures');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(data.reportNumber)}</title><style>
  * { box-sizing: border-box; }
  body { font-family: Arial, "Nirmala UI", "Noto Sans Devanagari", sans-serif; font-size: 10pt; color: #111; margin: 0; padding: 0 1px; line-height: 1.35; } /* 1px keeps the outer table borders */
  h1 { font-size: 12.5pt; margin: 0 0 8px; text-align: center; }
  h2 { font-size: 11.5pt; text-align: center; margin: 0 0 6px; }
  h3 { font-size: 10.5pt; margin: 10px 0 5px; break-after: avoid; }
  h4 { font-size: 10pt; margin: 9px 0 4px; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  th, td { border: 1px solid #555; padding: 3px 5px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  th { overflow-wrap: normal; } /* headings such as "Phase" are not broken inside a word */
  thead th { background: #e8eef7; text-align: center; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  table.facts th { width: 31%; font-weight: bold; }
  table.small { font-size: 8.5pt; }
  .c { text-align: center; }
  .fail { color: #b00020; font-weight: bold; }
  .annexure { break-before: page; }
  .result { font-size: 10.5pt; }
  .photos { display: flex; flex-wrap: wrap; gap: 8px; }
  figure { width: calc(50% - 4px); margin: 0; text-align: center; break-inside: avoid; border: 1px solid #999; padding: 4px; }
  figure img { max-width: 100%; max-height: 80mm; }
  figcaption { font-size: 8pt; }
  .closing { break-inside: avoid; }
  .signatures td { height: 24mm; text-align: center; vertical-align: bottom; width: 33.3%; }
  .end { text-align: center; font-weight: bold; margin-top: 10px; }
  /* Repeats on every printed page. Reports are approved from Phase 8. */
  .watermark { position: fixed; top: 42%; left: 0; right: 0; text-align: center; transform: rotate(-30deg);
    font-size: 54pt; font-weight: bold; color: rgba(190, 0, 0, 0.13); z-index: 10; pointer-events: none; }
  </style></head><body>
  <div class="watermark">NOT APPROVED</div>
  <h1>${esc(data.title)}</h1>
  <table class="facts">${details.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>
  ${data.specification ? `<h3>Specification</h3><p>${text(data.specification)}</p>` : ''}
  <h3>Summary of results</h3>${summary}
  <p>Note: ${annexureNote}</p>
  <p><b>Overall conclusion:</b> <span class="${data.conclusion === 'FAIL' ? 'fail' : ''}">${esc(verdictText(data.conclusion))}</span></p>
  ${data.remarks ? `<p><b>Remarks:</b> ${text(data.remarks)}</p>` : ''}
  ${equipment}
  ${data.jobs.map((j, i) => annexure(j, i + 1, options.photos)).join('')}
  <div class="closing">
    <p><b>Note:</b> ${text(options.branding.decisionRule)}</p>
    ${signatures}
    <p class="end">*** End of Report ***</p>
  </div>
  </body></html>`;
}

/** Chromium prints these two on every page. Their styles must be inline and sizes explicit. */
export function renderHeader(data: ReportData, options: RenderOptions): string {
  const b = options.branding;
  const logo = b.logo ? `<img src="${esc(b.logo)}" style="height:19mm">` : '';
  return `<div style="font-family:Arial,sans-serif;font-size:8.5pt;width:100%;padding:0 12mm;color:#111">
  <table style="width:100%;border-collapse:collapse"><tr>
    <td style="width:24mm">${logo}</td>
    <td style="text-align:center">
      <div style="font-size:10pt">${esc(b.labName)}</div>
      <div style="font-size:13pt;font-weight:bold">${esc(b.companyName)}</div>
      <div>${esc(b.address)}</div>
      ${data.ulrNumber ? `<div>ULR no.: ${esc(data.ulrNumber)}</div>` : ''}
      <div style="font-size:11pt;font-weight:bold">Test Report</div>
    </td><td style="width:24mm"></td>
  </tr></table>
  <table style="width:100%;border-collapse:collapse;border-top:1px solid #333;border-bottom:1px solid #333"><tr>
    <td>Test report no.: <b>${esc(data.labReference ?? data.reportNumber)}</b></td>
    <td style="text-align:center">System ref.: ${esc(data.reportNumber)} · ${esc(options.revisionLabel)}</td>
    <td style="text-align:right">Report date: ${printDate(data.reportDate)} · Not issued</td>
  </tr></table></div>`;
}

export function renderFooter(options: RenderOptions): string {
  const b = options.branding;
  const control = [b.formatNo ? `Format no. ${b.formatNo}` : '', b.amendment ? `Amend no./date: ${b.amendment}` : '']
    .filter(Boolean).join(' · ');
  return `<div style="font-family:Arial,sans-serif;width:100%;padding:0 12mm;color:#111">
  <div style="border-top:1px solid #333;padding-top:2px;font-size:7pt;text-align:justify">${esc(b.disclaimer)}</div>
  <table style="width:100%;font-size:8pt"><tr><td>${esc(control)}</td>
  <td style="text-align:right">Page <span class="pageNumber"></span> of <span class="totalPages"></span></td></tr></table></div>`;
}
