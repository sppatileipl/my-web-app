/** Dashboard. The server sends only the parts the user may see. */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { COLORS, Dashboard, monthLabel } from '../lib/analytics';
import { ChartCard } from '../components/ChartCard';
import { ExportButtons } from '../components/ExportButtons';
import { Kpi } from '../components/Kpi';
import { ErrorBox } from '../components/ui';
import { REQUEST_VIEW } from '../components/Layout';

export function HomePage() {
  const { t, user, can, lang } = useAuth();
  // The user id is part of the key, so another person's figures are never shown after signing in again.
  const query = useQuery({
    queryKey: ['dashboard', user!.id], refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Dashboard }>('/dashboard')).data,
  });
  const d = query.data;
  // Compact: small group headings, dense rows of figures, charts three across on wide screens.
  const heading = 'text-sm font-semibold text-slate-600';
  const grid = 'grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3';
  const both = !!d?.jobs && !!d?.reports;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="page-title">{t('dashboard')}</h1>
        <p className="text-sm text-slate-500">
          {t('welcome')}, {user!.fullName}{d ? ` · ${t('asOf')} ${showDate(d.asOf)}` : ''}
        </p>
      </div>
      <ErrorBox message={query.error ? errorText(query.error) : ''} />
      {query.isLoading && <p className="text-slate-500">{t('loading')}</p>}

      {d?.requests && (
        <section className="space-y-2">
          <h2 className={heading}>{t('testRequests')}</h2>
          <div className={grid}>
            <Kpi label={t('stagePending')} value={d.requests.pending} to="/requests" />
            <Kpi label={t('stageInProgress')} value={d.requests.inProgress} to="/requests" />
            <Kpi label={t('stageCompleted')} value={d.requests.completed} to="/requests" />
            <Kpi label={t('stageDelayed')} value={d.requests.delayed} alert />
            <Kpi label={t('stageRejected')} value={d.requests.rejected} to="/requests" />
            {d.issuedReports !== undefined && <Kpi label={t('issuedReports')} value={d.issuedReports} to="/issued-reports" />}
          </div>
          <p className="text-xs text-slate-500">
            {t('awaitingDeptApproval')}: {d.requests.awaitingApproval} · {t('awaitingSample')}: {d.requests.awaitingSample}
            {' · '}{t('delayedHint')}
          </p>
        </section>
      )}

      <div className={both ? 'grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]' : 'space-y-5'}>
      {d?.jobs && (
        <section className="space-y-2">
          <h2 className={heading}>{t('testJobs')}</h2>
          <div className={grid}>
            {d.jobs.mine !== null && <Kpi label={t('myOpenJobs')} value={d.jobs.mine} to="/test-jobs" />}
            <Kpi label={t('jobsScheduled')} value={d.jobs.scheduled} to="/test-jobs" />
            <Kpi label={t('jobsInProgress')} value={d.jobs.inProgress} to="/test-jobs" />
            <Kpi label={t('jobsOverdue')} value={d.jobs.overdue} to="/test-jobs" alert />
            <Kpi label={t('submittedThisMonth')} value={d.jobs.submittedThisMonth} />
            <Kpi label={t('failedThisMonth')} value={d.jobs.failedThisMonth} alert />
          </div>
        </section>
      )}

      {d?.reports && (
        <section className="space-y-2">
          <h2 className={heading}>{t('testReports')}</h2>
          <div className={grid}>
            <Kpi label={t('awaitingFinalApproval')} value={d.reports.awaitingApproval} to="/reports" />
            <Kpi label={t('kpiAwaitingIssue')} value={d.reports.awaitingIssue} to="/reports" />
          </div>
        </section>
      )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {d?.requests && (
          <ChartCard compact title={t('requestsPerMonth')} hint={t('requestsPerMonthHint')} category="name" categoryLabel={t('month')}
            data={d.requests.monthly.map((m) => ({ name: monthLabel(m.month, lang), count: m.count }))}
            series={[{ key: 'count', label: t('testRequests'), color: COLORS.blue }]} />
        )}
        {d?.jobs && (
          <ChartCard compact title={t('resultTrend')} category="name" categoryLabel={t('month')} stacked
            data={d.jobs.trend.map((m) => ({ ...m, name: monthLabel(m.month, lang) }))}
            series={[
              { key: 'other', label: t('otherResults'), color: COLORS.blue },
              { key: 'failed', label: t('failedResults'), color: COLORS.red },
            ]} />
        )}
        {!!d?.requests?.departments.length && (
          <ChartCard compact title={t('requestsByDepartment')} hint={t('allSubmittedHint')} category="department"
            categoryLabel={t('department')} horizontal data={d.requests.departments}
            series={[{ key: 'total', label: t('testRequests'), color: COLORS.blue }]} />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {!!d?.requests?.attention.length && (
          <section className="card p-4">
            <h2 className="font-semibold">{t('delayedRequests')}</h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {d.requests.attention.map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span><Link className="link-btn" to={`/requests/${r.id}`}>{r.requestNumber}</Link> {r.projectName}
                    <span className="text-slate-500"> · {r.department}</span></span>
                  <span className="text-red-700">{t('requiredBy')} {showDate(r.requiredDate)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {d?.equipment && (
          <section className="card p-4">
            <h2 className="font-semibold">{t('equipmentAlerts')}</h2>
            <p className="mt-1 text-sm">
              {t('calibration')}: <b>{d.equipment.calibrationOverdue}</b> {t('overdueWord')}, <b>{d.equipment.calibrationDue}</b> {t('dueSoonWord')} ({d.equipment.calibrationDueDays} {t('days')})
              <br />
              {t('maintenance')}: <b>{d.equipment.maintenanceOverdue}</b> {t('overdueWord')}, <b>{d.equipment.maintenanceDue}</b> {t('dueSoonWord')} ({d.equipment.maintenanceDueDays} {t('days')})
            </p>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {d.equipment.items.map((i) => (
                <li key={`${i.kind}-${i.id}`} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span><Link className="link-btn" to={`/equipment/${i.id}`}>{i.code}</Link> {i.name}
                    <span className="text-slate-500"> · {t(i.kind === 'CALIBRATION' ? 'calibration' : 'maintenance')}</span></span>
                  <span className={i.stage === 'OVERDUE' ? 'font-medium text-red-700' : 'text-slate-700'}>
                    {t(i.stage === 'OVERDUE' ? 'overdueWord' : 'dueSoonWord')} · {showDate(i.due)}
                  </span>
                </li>
              ))}
              {!d.equipment.items.length && <li className="py-3 text-slate-500">{t('noRecords')}</li>}
            </ul>
          </section>
        )}
      </div>

      {d?.requests && REQUEST_VIEW.some(can) && (
        <section className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">{t('exportMyRequests')}</h2>
            <p className="text-xs text-slate-500">{t('exportMyRequestsHint')}</p>
          </div>
          <ExportButtons dataset="requests" />
        </section>
      )}
    </div>
  );
}
