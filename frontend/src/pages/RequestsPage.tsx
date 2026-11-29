import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, errorText, fetchAll, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { PRIORITY_LABEL, showDate, showDateTime, STATUS_LABEL, TestRequest } from '../lib/requests';
import { Column, DataTable } from '../components/DataTable';
import { PriorityText, RequestStatusBadge } from '../components/RequestBadges';
import { ErrorBox, useDebounced } from '../components/ui';

const EMPTY = { status: '', priority: '', departmentId: '', from: '', to: '', view: 'all' };

export function RequestsPage() {
  const { t, can } = useAuth();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'createdAt', dir: 'desc' });
  const term = useDebounced(search);
  const params = { search: term, ...filters, sortBy: sort.by, sortDir: sort.dir };
  const set = (key: keyof typeof EMPTY, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };

  const list = useQuery({
    queryKey: ['requests', params, page],
    queryFn: () => api<Page<TestRequest>>(`/test-requests?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const departments = useQuery({
    queryKey: ['departments', 'all'],
    enabled: can('departments.view') && can('requests.view_all'),
    queryFn: () => fetchAll<{ id: number; name: string; code: string; status: string }>('/departments', {}),
  });

  const exportCsv = useMutation({
    mutationFn: async () => {
      const rows = await fetchAll<TestRequest>('/test-requests', params);
      downloadCsv('test-requests.csv', [
        [t('requestNumber'), t('projectName'), t('department'), t('requester'), t('customer'), t('product'),
          t('sampleQuantity'), t('priority'), t('requiredDate'), t('status'), t('createdOn')],
        ...rows.map((r) => [r.requestNumber, r.projectName, r.department.name, r.requester.name, r.customer?.name,
          r.product.name, r.sampleQuantity, t(PRIORITY_LABEL[r.priority]), showDate(r.requiredDate),
          t(STATUS_LABEL[r.status]), showDateTime(r.createdAt)]),
      ]);
    },
  });

  const columns: Column<TestRequest>[] = [
    { key: 'number', label: t('requestNumber'), sortKey: 'requestNumber',
      render: (r) => <Link to={`/requests/${r.id}`} className="link-btn whitespace-nowrap font-mono">{r.requestNumber}</Link> },
    { key: 'project', label: t('projectName'), sortKey: 'projectName',
      render: (r) => <><div className="font-medium">{r.projectName}</div><div className="text-xs text-slate-500">{r.product.name}</div></> },
    { key: 'department', label: t('department'),
      render: (r) => <><div>{r.department.name}</div><div className="text-xs text-slate-500">{r.requester.name}</div></> },
    { key: 'priority', label: t('priority'), render: (r) => <PriorityText priority={r.priority} /> },
    { key: 'required', label: t('requiredDate'), sortKey: 'requiredDate',
      render: (r) => <span className="whitespace-nowrap">{showDate(r.requiredDate)}{r.overdue && <span className="ml-2 text-xs font-semibold text-red-700">{t('overdue')}</span>}</span> },
    { key: 'status', label: t('status'), sortKey: 'status', render: (r) => <RequestStatusBadge status={r.status} /> },
  ];

  const views: { value: string; label: Parameters<typeof t>[0]; show: boolean }[] = [
    { value: 'all', label: 'viewAll', show: true },
    { value: 'mine', label: 'viewMine', show: can('requests.create') },
    { value: 'to_approve', label: 'viewToApprove', show: can('requests.approve') },
    { value: 'overdue', label: 'overdue', show: true },
  ];

  const failure = list.error ?? exportCsv.error;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('testRequests')}</h1>
        <div className="flex gap-2">
          <button className="btn-secondary" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>{t('exportCsv')}</button>
          {can('requests.create') && <Link to="/requests/new" className="btn-primary">{t('newRequest')}</Link>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {views.filter((v) => v.show).map((v) => (
          <button key={v.value} aria-pressed={filters.view === v.value}
            className={filters.view === v.value ? 'btn-primary' : 'btn-secondary'} onClick={() => set('view', v.value)}>
            {t(v.label)}
          </button>
        ))}
      </div>
      <div className="card grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
        <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input" aria-label={t('status')} value={filters.status} onChange={(e) => set('status', e.target.value)}>
          <option value="">{t('allStatuses')}</option>
          {Object.entries(STATUS_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        <select className="input" aria-label={t('priority')} value={filters.priority} onChange={(e) => set('priority', e.target.value)}>
          <option value="">{t('allPriorities')}</option>
          {Object.entries(PRIORITY_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        {departments.data && (
          <select className="input" aria-label={t('department')} value={filters.departmentId} onChange={(e) => set('departmentId', e.target.value)}>
            <option value="">{t('allDepartments')}</option>
            {departments.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm">
          <span className="whitespace-nowrap">{t('fromDate')}</span>
          <input className="input" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="whitespace-nowrap">{t('toDate')}</span>
          <input className="input" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} />
        </label>
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
    </div>
  );
}
