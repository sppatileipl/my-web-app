import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { REPORT_QUERY_KEYS, REPORT_STATUS_LABEL, reportKindLabel, ReportRow } from '../lib/reports';
import { VERDICT_LABEL } from '../lib/testmaster';
import { Column, DataTable } from '../components/DataTable';
import { ReportForm } from '../components/ReportForm';
import { ReportStatusBadge } from '../components/ReportStatusBadge';
import { VerdictBadge } from '../components/TestMasterBadges';
import { ErrorBox, useDebounced } from '../components/ui';

export function ReportsPage() {
  const { t, can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'reportNumber', dir: 'desc' });
  const term = useDebounced(search);
  const params = { search: term, status, conclusion, mine: String(mine), sortBy: sort.by, sortDir: sort.dir };
  const list = useQuery({
    queryKey: ['reports', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<ReportRow>>(`/reports?${qs({ ...params, page, pageSize: 20 })}`),
  });

  const columns: Column<ReportRow>[] = [
    { key: 'number', label: t('reportNumber'), sortKey: 'reportNumber', render: (r) => (
      <><Link to={`/reports/${r.id}`} className="link-btn whitespace-nowrap font-mono">{r.reportNumber}</Link>
        {r.labReference && <div className="text-xs text-slate-500">{r.labReference}</div>}</>) },
    { key: 'title', label: t('reportTitle'), render: (r) => (
      <><div>{r.title}</div><div className="text-xs text-slate-500">{r.sampleCode} · {r.requestNumber}</div></>) },
    { key: 'kind', label: t('reportKind'), render: (r) => t(reportKindLabel(r.source)) },
    { key: 'engineer', label: t('engineer'), render: (r) => r.engineerName },
    { key: 'date', label: t('reportDate'), sortKey: 'reportDate', render: (r) => showDate(r.reportDate) },
    { key: 'revision', label: t('revision'), render: (r) => r.currentVersion || '—' },
    { key: 'status', label: t('status'), sortKey: 'status', render: (r) => (
      <><ReportStatusBadge status={r.status} />
        {r.status === 'UNDER_REVIEW' && (
          <div className="mt-1 text-xs text-slate-500">{t('awaitingApproval')}</div>
        )}</>) },
    { key: 'conclusion', label: t('conclusion'), render: (r) => <VerdictBadge verdict={r.conclusion} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('testReports')}</h1>
        {can('reports.prepare') && <button className="btn-primary" onClick={() => setCreating(true)}>{t('newReport')}</button>}
      </div>
      <div className="card grid items-center gap-3 p-3 sm:grid-cols-4">
        <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')}
          value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input" aria-label={t('status')} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('allStatuses')}</option>
          {Object.entries(REPORT_STATUS_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        <select className="input" aria-label={t('conclusion')} value={conclusion} onChange={(e) => { setConclusion(e.target.value); setPage(1); }}>
          <option value="">{t('allVerdicts')}</option>
          {Object.entries(VERDICT_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} />{t('myReports')}
        </label>
      </div>
      <ErrorBox message={list.error ? errorText(list.error) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      {creating && (
        <ReportForm onClose={() => setCreating(false)} onSaved={(id) => {
          for (const key of REPORT_QUERY_KEYS) client.invalidateQueries({ queryKey: [key] });
          navigate(`/reports/${id}`);
        }} />
      )}
    </div>
  );
}
