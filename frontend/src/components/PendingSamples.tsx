/** Test requests that are with the laboratory but have no sample registered yet. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate, TestRequest } from '../lib/requests';
import { Column, DataTable } from './DataTable';
import { PriorityText } from './RequestBadges';
import { ErrorBox, useDebounced } from './ui';

export function PendingSamples() {
  const { t, can } = useAuth();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'requiredDate', dir: 'asc' });
  const term = useDebounced(search);
  const params = { search: term, status: 'SUBMITTED_TO_LAB', sortBy: sort.by, sortDir: sort.dir };
  const list = useQuery({
    queryKey: ['requests', 'pending-samples', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<TestRequest>>(`/test-requests?${qs({ ...params, page, pageSize: 20 })}`),
  });

  const columns: Column<TestRequest>[] = [
    { key: 'number', label: t('requestNumber'), sortKey: 'requestNumber',
      render: (r) => <Link to={`/requests/${r.id}`} className="link-btn whitespace-nowrap font-mono">{r.requestNumber}</Link> },
    { key: 'project', label: t('projectName'), sortKey: 'projectName',
      render: (r) => <><div className="font-medium">{r.projectName}</div><div className="text-xs text-slate-500">{r.product.name}</div></> },
    { key: 'department', label: t('department'),
      render: (r) => <><div>{r.department.name}</div><div className="text-xs text-slate-500">{r.requester.name}</div></> },
    { key: 'quantity', label: t('sampleQuantity'), render: (r) => r.sampleQuantity },
    { key: 'priority', label: t('priority'), render: (r) => <PriorityText priority={r.priority} /> },
    { key: 'required', label: t('requiredDate'), sortKey: 'requiredDate',
      render: (r) => <span className="whitespace-nowrap">{showDate(r.requiredDate)}{r.overdue && <span className="ml-2 text-xs font-semibold text-red-700">{t('overdue')}</span>}</span> },
    ...(can('samples.manage') ? [{ key: 'action', label: '', render: (r: TestRequest) => (
      <Link to={`/samples/new?requestId=${r.id}`} className="btn-secondary whitespace-nowrap">{t('registerSample')}</Link>) }] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="card p-3">
        <input className="input max-w-md" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      <ErrorBox message={list.error ? errorText(list.error) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
    </div>
  );
}
