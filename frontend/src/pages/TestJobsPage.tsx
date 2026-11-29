import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { JOB_QUERY_KEYS, JOB_STATUS_LABEL, JobRow } from '../lib/testjobs';
import { VERDICT_LABEL } from '../lib/testmaster';
import { Column, DataTable } from '../components/DataTable';
import { JobStatusBadge } from '../components/JobBadges';
import { JobForm } from '../components/JobForm';
import { VerdictBadge } from '../components/TestMasterBadges';
import { ErrorBox, useDebounced } from '../components/ui';

export function TestJobsPage() {
  const { t, can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [verdict, setVerdict] = useState('');
  const [mine, setMine] = useState(false);
  const [overdue, setOverdue] = useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'jobNumber', dir: 'desc' });
  const term = useDebounced(search);
  const params = {
    search: term, status, verdict, mine: String(mine), overdue: String(overdue), sortBy: sort.by, sortDir: sort.dir,
  };
  const list = useQuery({
    queryKey: ['test-jobs', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<JobRow>>(`/test-jobs?${qs({ ...params, page, pageSize: 20 })}`),
  });

  const columns: Column<JobRow>[] = [
    { key: 'job', label: t('jobNumber'), sortKey: 'jobNumber', render: (j) => (
      <Link to={`/test-jobs/${j.id}`} className="link-btn whitespace-nowrap font-mono">{j.jobNumber}</Link>) },
    { key: 'test', label: t('testName'), render: (j) => (
      <><div>{j.testName}</div><div className="text-xs text-slate-500">{j.sampleCode} · {j.requestNumber}</div></>) },
    { key: 'engineer', label: t('engineer'), render: (j) => j.engineerName },
    { key: 'plan', label: t('plannedEnd'), sortKey: 'plannedEnd', render: (j) => (
      <span className={`whitespace-nowrap ${j.overdue ? 'font-semibold text-red-700' : ''}`}>
        {showDate(j.plannedEnd)}{j.overdue ? ` · ${t('overdue')}` : ''}</span>) },
    { key: 'status', label: t('status'), sortKey: 'status', render: (j) => <JobStatusBadge status={j.status} /> },
    { key: 'verdict', label: t('verdict'), render: (j) => <VerdictBadge verdict={j.verdict} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('testJobs')}</h1>
        {can('jobs.assign') && <button className="btn-primary" onClick={() => setCreating(true)}>{t('newJob')}</button>}
      </div>
      <div className="card grid items-center gap-3 p-3 sm:grid-cols-3">
        <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')}
          value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input" aria-label={t('status')} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('allStatuses')}</option>
          {Object.entries(JOB_STATUS_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        <select className="input" aria-label={t('verdict')} value={verdict} onChange={(e) => { setVerdict(e.target.value); setPage(1); }}>
          <option value="">{t('allVerdicts')}</option>
          {Object.entries(VERDICT_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} />{t('myJobs')}
        </label>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={overdue} onChange={(e) => { setOverdue(e.target.checked); setPage(1); }} />{t('overdue')}
        </label>
      </div>
      <ErrorBox message={list.error ? errorText(list.error) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(j) => j.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      {creating && (
        <JobForm onClose={() => setCreating(false)} onSaved={(id) => {
          for (const key of JOB_QUERY_KEYS) client.invalidateQueries({ queryKey: [key] });
          navigate(`/test-jobs/${id}`);
        }} />
      )}
    </div>
  );
}
