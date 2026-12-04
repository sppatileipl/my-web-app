/** The rows behind each exportable report. Column headings are in English. */
import { prisma } from '../../lib/prisma';
import { AuthUser, RequestMeta } from '../../lib/context';
import { badRequest, forbidden } from '../../lib/errors';
import { loadReportTexts } from '../settings/settings.service';
import { writeAudit } from '../audit/audit.service';
import { todayInIndia } from '../requests/requests.policy';
import { htmlToPdf } from '../reports/digital/report-pdf';
import { day } from '../equipment/equipment.dto';
import { byDepartment, canExport, Dataset, inPeriod, Period, turnaround, workload } from './analytics.policy';
import { loadJobs, loadMachineUse, loadRequests, loadTurnaround } from './analytics.service';
import { CellType, Table, toCsv, toHtml, toXlsx } from './table-export';
import { ExportFormat } from './analytics.validation';

export const MAX_ROWS = 5000;
export const MAX_PDF_ROWS = 1000;

const label = (code: string | null) => (code ? code.replace(/_/g, ' ') : '');
const cols = (spec: [string, CellType?][]) => spec.map(([header, type = 'text']) => ({ header, type }));
type Body = Pick<Table, 'title' | 'columns' | 'rows'> & { currentOnly?: boolean };

const BUILD: Record<Dataset, (actor: AuthUser, p: Period, today: string) => Promise<Body>> = {
  async requests(actor, p, today) {
    const rows = (await loadRequests(actor, today)).filter((r) => inPeriod(r.submittedOn, p));
    return {
      title: 'Test request register',
      columns: cols([['Request No.'], ['Submitted', 'date'], ['Department'], ['Requester'], ['Project'], ['Customer'],
        ['Product'], ['Priority'], ['Required by', 'date'], ['Status'], ['Progress'], ['Delayed'],
        ['Samples', 'number'], ['Issued reports', 'number']]),
      rows: rows.map((r) => [r.requestNumber, r.submittedOn, r.department, r.requester, r.projectName, r.customer,
        r.product, label(r.priority), r.requiredDate, label(r.status), label(r.stage), r.delayed ? 'Yes' : 'No',
        r.samples, r.issuedReports]),
    };
  },
  async departments(actor, p, today) {
    const rows = byDepartment((await loadRequests(actor, today)).filter((r) => inPeriod(r.submittedOn, p)));
    return {
      title: 'Requests by department',
      columns: cols([['Department'], ['Requests', 'number'], ['Pending', 'number'], ['In progress', 'number'],
        ['Completed', 'number'], ['Rejected', 'number'], ['Delayed', 'number']]),
      rows: rows.map((r) => [r.department, r.total, r.pending, r.inProgress, r.completed, r.rejected, r.delayed]),
    };
  },
  async jobs(_actor, p, today) {
    const rows = (await loadJobs()).filter((j) => inPeriod(j.plannedStart, p));
    return {
      title: 'Test job register',
      columns: cols([['Job No.'], ['Request No.'], ['Sample'], ['Department'], ['Test'], ['Engineer'],
        ['Planned start', 'date'], ['Planned end', 'date'], ['Started', 'date'], ['Submitted', 'date'],
        ['Status'], ['Verdict'], ['Overdue']]),
      rows: rows.map((j) => [j.jobNumber, j.requestNumber, j.sampleCode, j.department, j.test, j.engineer,
        j.plannedStart, j.plannedEnd, j.startedOn, j.submittedOn, label(j.status),
        j.status === 'SUBMITTED' ? label(j.verdict) : '',
        (j.status === 'SCHEDULED' || j.status === 'IN_PROGRESS') && j.plannedEnd < today ? 'Yes' : 'No']),
    };
  },
  async failed(_actor, p) {
    const rows = (await loadJobs()).filter((j) => j.verdict === 'FAIL' && inPeriod(j.submittedOn, p));
    return {
      title: 'Failed tests',
      columns: cols([['Job No.'], ['Submitted', 'date'], ['Request No.'], ['Sample'], ['Department'], ['Product'],
        ['Test'], ['Engineer']]),
      rows: rows.map((j) => [j.jobNumber, j.submittedOn, j.requestNumber, j.sampleCode, j.department, j.product,
        j.test, j.engineer]),
    };
  },
  async workload(_actor, p, today) {
    return {
      title: 'Engineer workload',
      columns: cols([['Engineer'], ['Scheduled (on time)', 'number'], ['In progress (on time)', 'number'],
        ['Overdue', 'number'], ['Open jobs', 'number'], ['Submitted in period', 'number']]),
      rows: workload(await loadJobs(), p, today)
        .map((w) => [w.engineer, w.scheduled, w.inProgress, w.overdue, w.open, w.submitted]),
    };
  },
  async utilization(_actor, p) {
    return {
      title: 'Equipment utilization',
      columns: cols([['Equipment ID'], ['Name'], ['Test jobs', 'number'], ['Test-timer hours', 'number']]),
      rows: (await loadMachineUse(p)).map((m) => [m.code, m.name, m.jobs, m.hours]),
    };
  },
  async turnaround(_actor, p) {
    return {
      title: 'Turnaround time',
      columns: cols([['Report No.'], ['Request No.'], ['Sample'], ['Department'], ['Request submitted', 'date'],
        ['Sample received', 'date'], ['First issued', 'date'], ['Required by', 'date'],
        ['Days from submission', 'number'], ['Days from sample receipt', 'number'], ['On time']]),
      rows: (await loadTurnaround(p)).map((f) => {
        const t = turnaround(f);
        return [f.reportNumber, f.requestNumber, f.sampleCode, f.department, f.submittedOn, f.sampleReceivedOn,
          f.issuedOn, f.requiredDate, t.totalDays, t.labDays, t.onTime ? 'Yes' : 'No'];
      }),
    };
  },
  async calibration(_actor, _p, today) {
    const machines = await prisma.equipment.findMany({
      where: { deletedAt: null, status: { not: 'RETIRED' }, calibrationRequired: true },
      orderBy: [{ calibrationDueDate: 'asc' }, { equipmentCode: 'asc' }],
    });
    return {
      title: 'Calibration status', currentOnly: true,
      columns: cols([['Equipment ID'], ['Name'], ['Serial No.'], ['Location'], ['Equipment status'],
        ['Last calibration', 'date'], ['Result'], ['Due date', 'date'], ['Calibration state']]),
      rows: machines.map((m) => {
        const due = day(m.calibrationDueDate);
        const state = !due ? 'Not calibrated' : due < today ? 'Overdue' : 'Within due date';
        return [m.equipmentCode, m.name, m.serialNumber, m.location, label(m.status), day(m.lastCalibrationDate),
          label(m.calibrationResult), due, m.recalibrationPending ? 'Recalibration required' : state];
      }),
    };
  },
};

const TYPES: Record<ExportFormat, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

const show = (d: string) => d.split('-').reverse().join('-');

export async function exportDataset(
  actor: AuthUser, meta: RequestMeta, dataset: Dataset, format: ExportFormat, period: Period,
) {
  if (!canExport(actor, dataset)) throw forbidden();
  const today = todayInIndia();
  const body = await BUILD[dataset](actor, period, today);
  const limit = format === 'pdf' ? MAX_PDF_ROWS : MAX_ROWS;
  if (body.rows.length > limit) {
    throw badRequest(`This export has ${body.rows.length} rows; the limit is ${limit}. Choose a shorter period`
      + `${format === 'pdf' ? ' or export to Excel' : ''}.`);
  }
  const scope = body.currentOnly ? `Position on ${show(today)}` : `Period ${show(period.from)} to ${show(period.to)}`;
  const table: Table = {
    title: body.title, columns: body.columns, rows: body.rows,
    subtitle: `${scope} · Generated on ${show(today)} by ${actor.fullName} · ${body.rows.length} rows`,
  };
  const data = format === 'csv' ? toCsv(table)
    : format === 'xlsx' ? toXlsx(table)
      : await htmlToPdf(toHtml(table, (await loadReportTexts()).companyName), {
        format: 'A4', landscape: true, printBackground: true, displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: '<div style="width:100%;font-size:8px;text-align:center">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
        margin: { top: '10mm', bottom: '14mm', left: '8mm', right: '8mm' },
      });
  await writeAudit(prisma, meta, {
    userId: actor.id, action: 'EXPORT', entityType: 'analytics',
    newValue: { dataset, format, rows: body.rows.length, from: period.from, to: period.to },
  });
  return { data, type: TYPES[format], fileName: `testlab-${dataset}-${today}.${format}` };
}
