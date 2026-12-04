/** Laboratory analytics for a chosen period, with report downloads. */
import { FormEvent, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { Analytics, COLORS, monthLabel } from '../lib/analytics';
import { ChartCard } from '../components/ChartCard';
import { ExportButtons } from '../components/ExportButtons';
import { Kpi } from '../components/Kpi';
import { ErrorBox, Field } from '../components/ui';
import { Key } from '../i18n/translations';

const REPORTS: [string, Key][] = [
  ['requests', 'repRequests'], ['departments', 'repDepartments'], ['jobs', 'repJobs'], ['failed', 'repFailed'],
  ['workload', 'repWorkload'], ['utilization', 'repUtilization'], ['turnaround', 'repTurnaround'],
  ['calibration', 'repCalibration'],
];

export function AnalyticsPage() {
  const { t, user, lang } = useAuth();
  const [draft, setDraft] = useState({ from: '', to: '' });
  // Empty dates mean the last twelve months, which the server fills in.
  const [period, setPeriod] = useState({ from: '', to: '' });
  const [report, setReport] = useState('requests');
  const query = useQuery({
    queryKey: ['analytics', user!.id, period], refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Analytics }>(`/analytics?${qs(period)}`)).data,
  });
  const a = query.data;
  const apply = (e: FormEvent) => { e.preventDefault(); setPeriod(draft); };
  const days = (v: number | null) => (v === null ? '–' : `${v} ${t('days')}`);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">{t('analytics')}</h1>
        {a && <p className="text-sm text-slate-500">{showDate(a.period.from)} – {showDate(a.period.to)}</p>}
      </div>
      <form onSubmit={apply} className="card flex flex-wrap items-end gap-3 p-4">
        <Field label={t('fromDate')}>
          <input type="date" className="input" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        </Field>
        <Field label={t('toDate')}>
          <input type="date" className="input" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        </Field>
        <button type="submit" className="btn-primary">{t('apply')}</button>
        <p className="text-xs text-slate-500">{t('periodHint')}</p>
      </form>

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">{t('downloadReports')}</h2>
        <div className="max-w-sm">
          <Field label={t('reportName')}>
            <select className="input" value={report} onChange={(e) => setReport(e.target.value)}>
              {REPORTS.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
            </select>
          </Field>
        </div>
        <ExportButtons key={report} dataset={report} from={period.from} to={period.to} />
        <p className="text-xs text-slate-500">{t('exportHint')}</p>
      </section>

      <ErrorBox message={query.error ? errorText(query.error) : ''} />
      {query.isLoading && <p className="text-slate-500">{t('loading')}</p>}

      {a && (
        <>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">{t('repTurnaround')}</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Kpi label={t('reportsIssuedCount')} value={a.turnaround.count} />
              <Kpi label={t('avgTotalDays')} value={days(a.turnaround.averageTotalDays)} />
              <Kpi label={t('medianTotalDays')} value={days(a.turnaround.medianTotalDays)} />
              <Kpi label={t('avgLabDays')} value={days(a.turnaround.averageLabDays)} />
              <Kpi label={t('medianLabDays')} value={days(a.turnaround.medianLabDays)} />
              <Kpi label={t('onTime')} value={a.turnaround.onTimePercent === null ? '–' : `${a.turnaround.onTimePercent}%`} />
            </div>
            <p className="text-xs text-slate-500">{t('tatHint')}</p>
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard title={t('tatTrend')} category="name" categoryLabel={t('month')}
              data={a.turnaround.monthly.map((m) => ({ ...m, name: monthLabel(m.month, lang) }))}
              series={[
                { key: 'totalDays', label: t('daysFromSubmission'), color: COLORS.blue },
                { key: 'labDays', label: t('daysFromSample'), color: COLORS.aqua },
              ]} />
            <ChartCard title={t('resultTrend')} category="name" categoryLabel={t('month')} stacked
              data={a.trend.map((m) => ({ ...m, name: monthLabel(m.month, lang) }))}
              series={[
                { key: 'other', label: t('otherResults'), color: COLORS.blue },
                { key: 'failed', label: t('failedResults'), color: COLORS.red },
              ]} />
            <ChartCard title={t('requestsByDepartment')} category="department" categoryLabel={t('department')} horizontal
              data={a.departments} series={[{ key: 'total', label: t('testRequests'), color: COLORS.blue }]} />
            <ChartCard title={t('failedByTest')} category="test" categoryLabel={t('testName')} horizontal
              data={a.failedByTest} series={[{ key: 'failed', label: t('failedResults'), color: COLORS.red }]} />
            <ChartCard title={t('openWorkload')} hint={t('openWorkloadHint')} category="engineer"
              categoryLabel={t('engineer')} horizontal stacked data={a.workload.filter((w) => w.open > 0)}
              series={[
                { key: 'scheduled', label: t('jobsScheduled'), color: COLORS.blue },
                { key: 'inProgress', label: t('jobsInProgress'), color: COLORS.aqua },
                { key: 'overdue', label: t('jobsOverdue'), color: COLORS.red },
              ]} />
            <ChartCard title={t('submittedByEngineer')} category="engineer" categoryLabel={t('engineer')} horizontal
              data={a.workload} series={[{ key: 'submitted', label: t('submittedJobs'), color: COLORS.blue }]} />
            <ChartCard title={t('equipmentHours')} hint={t('utilizationHint')} category="code" categoryLabel={t('equipment')}
              horizontal data={a.equipment.filter((m) => m.jobs > 0).slice(0, 15)}
              series={[{ key: 'hours', label: t('timerHours'), color: COLORS.blue }]} />
            <ChartCard title={t('equipmentJobs')} category="code" categoryLabel={t('equipment')} horizontal
              data={a.equipment.filter((m) => m.jobs > 0).slice(0, 15)}
              series={[{ key: 'jobs', label: t('testJobs'), color: COLORS.blue }]} />
          </div>
        </>
      )}
    </div>
  );
}
