import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, errorText, fetchAll, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { showDateTime } from '../lib/requests';
import { CONDITION_LABEL, Sample, SAMPLE_STATUS_LABEL } from '../lib/samples';
import { Column, DataTable } from '../components/DataTable';
import { PendingSamples } from '../components/PendingSamples';
import { SampleStatusBadge } from '../components/SampleStatusBadge';
import { ErrorBox, useDebounced } from '../components/ui';

const EMPTY = { status: '', condition: '', departmentId: '', from: '', to: '', retestOnly: 'false' };

export function SamplesPage() {
  const { t, can } = useAuth();
  const [query, setQuery] = useSearchParams();
  const pending = query.get('tab') === 'pending';
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'receivedAt', dir: 'desc' });
  const term = useDebounced(search);
  const params = { search: term, ...filters, sortBy: sort.by, sortDir: sort.dir };
  const set = (key: keyof typeof EMPTY, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };

  const list = useQuery({
    queryKey: ['samples', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<Sample>>(`/samples?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const departments = useQuery({
    queryKey: ['departments', 'all'], enabled: can('departments.view') && can('requests.view_all'),
    queryFn: () => fetchAll<{ id: number; name: string; code: string; status: string }>('/departments', {}),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const rows = await fetchAll<Sample>('/samples', params);
      downloadCsv('samples.csv', [
        [t('sampleCode'), t('testRequest'), t('department'), t('product'), t('quantity'), t('unit'), t('batchNumber'),
          t('condition'), t('status'), t('storageLocation'), t('receivedAt'), t('receivedBy'), t('retestOf')],
        ...rows.map((s) => [s.sampleCode, s.request.requestNumber, s.request.department, s.request.product, s.quantity,
          s.unit, s.batchNumber, t(CONDITION_LABEL[s.condition]), t(SAMPLE_STATUS_LABEL[s.status]), s.storageLocation,
          showDateTime(s.receivedAt), s.receivedBy, s.retestOf?.sampleCode]),
      ]);
    },
  });

  // A USB scanner that types like a keyboard also works here.
  const openCode = (e: FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    const found = value.match(/SMP-\d{4}-\d{4,}/i)?.[0] ?? value;
    if (found) navigate(`/samples/code/${encodeURIComponent(found.toUpperCase())}`);
  };

  const columns: Column<Sample>[] = [
    { key: 'code', label: t('sampleCode'), sortKey: 'sampleCode', render: (s) => (
      <><Link to={`/samples/${s.id}`} className="link-btn whitespace-nowrap font-mono">{s.sampleCode}</Link>
        {s.retestOf && <div className="text-xs text-slate-500">{t('retestOf')} {s.retestOf.sampleCode}</div>}</>) },
    { key: 'request', label: t('testRequest'), render: (s) => (
      <><div className="font-mono text-xs">{s.request.requestNumber}</div><div>{s.request.product}</div>
        <div className="text-xs text-slate-500">{s.request.department}</div></>) },
    { key: 'quantity', label: t('quantity'), render: (s) => `${s.quantity} ${s.unit}` },
    { key: 'condition', label: t('condition'), render: (s) => t(CONDITION_LABEL[s.condition]) },
    { key: 'location', label: t('storageLocation'), render: (s) => s.storageLocation ?? '—' },
    { key: 'received', label: t('receivedAt'), sortKey: 'receivedAt', render: (s) => showDateTime(s.receivedAt) },
    { key: 'status', label: t('status'), sortKey: 'status', render: (s) => <SampleStatusBadge status={s.status} /> },
  ];

  const failure = list.error ?? exportCsv.error;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('samples')}</h1>
        <div className="flex gap-2">
          {!pending && <button className="btn-secondary" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>{t('exportCsv')}</button>}
          {can('samples.manage') && <Link to="/samples/new" className="btn-primary">{t('registerSample')}</Link>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {([['', 'registeredSamples'], ['pending', 'pendingSamples']] as const).map(([value, label]) => (
          <button key={label} aria-pressed={pending === (value === 'pending')}
            className={pending === (value === 'pending') ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setQuery(value ? { tab: value } : {}, { replace: true })}>{t(label)}</button>
        ))}
      </div>
      {pending ? <PendingSamples /> : <>
      <form className="card flex flex-wrap gap-2 p-3" onSubmit={openCode}>
        <input className="input max-w-md font-mono" maxLength={200} placeholder={t('findByCode')} aria-label={t('findByCode')}
          value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn-secondary">{t('open')}</button>
      </form>
      <div className="card grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
        <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input" aria-label={t('status')} value={filters.status} onChange={(e) => set('status', e.target.value)}>
          <option value="">{t('allStatuses')}</option>
          {Object.entries(SAMPLE_STATUS_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        <select className="input" aria-label={t('condition')} value={filters.condition} onChange={(e) => set('condition', e.target.value)}>
          <option value="">{t('allConditions')}</option>
          {Object.entries(CONDITION_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        {departments.data && (
          <select className="input" aria-label={t('department')} value={filters.departmentId} onChange={(e) => set('departmentId', e.target.value)}>
            <option value="">{t('allDepartments')}</option>
            {departments.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm"><span className="whitespace-nowrap">{t('fromDate')}</span>
          <input className="input" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><span className="whitespace-nowrap">{t('toDate')}</span>
          <input className="input" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={filters.retestOnly === 'true'} onChange={(e) => set('retestOnly', String(e.target.checked))} />
          {t('retestsOnly')}
        </label>
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(s) => s.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      </>}
    </div>
  );
}
