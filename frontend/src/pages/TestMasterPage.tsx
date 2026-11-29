import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Key } from '../i18n/translations';
import { LAYOUT_LABEL, TEMPLATE_STATUS_LABEL, TemplateRow } from '../lib/testmaster';
import { Column, DataTable } from '../components/DataTable';
import { MasterKind, SimpleMaster } from '../components/SimpleMaster';
import { TemplateStatusBadge } from '../components/TestMasterBadges';
import { ErrorBox, useDebounced } from '../components/ui';

type Tab = 'templates' | MasterKind;
const TABS: [Tab, Key][] = [
  ['templates', 'testTemplates'], ['test-methods', 'testMethods'], ['test-standards', 'standards'], ['test-types', 'testTypes'],
];

export function TestMasterPage() {
  const { t } = useAuth();
  const [query, setQuery] = useSearchParams();
  const tab = TABS.find(([key]) => key === query.get('tab'))?.[0] ?? 'templates';
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('testMaster')}</h1>
      <div className="flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <button key={key} aria-pressed={tab === key} className={tab === key ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setQuery({ tab: key }, { replace: true })}>{t(label)}</button>
        ))}
      </div>
      {tab === 'templates' ? <TemplateList /> : <SimpleMaster key={tab} kind={tab} />}
    </div>
  );
}

function TemplateList() {
  const { t, can } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'code', dir: 'asc' });
  const term = useDebounced(search);
  const params = { search: term, status, sortBy: sort.by, sortDir: sort.dir };
  const list = useQuery({
    queryKey: ['test-templates', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<TemplateRow>>(`/test-templates?${qs({ ...params, page, pageSize: 20 })}`),
  });

  const columns: Column<TemplateRow>[] = [
    { key: 'code', label: t('code'), sortKey: 'code', render: (r) => (
      <Link to={`/test-master/templates/${r.id}`} className="link-btn whitespace-nowrap font-mono">{r.code}</Link>) },
    { key: 'revision', label: t('revision'), render: (r) => r.revision },
    { key: 'name', label: t('name'), sortKey: 'name', render: (r) => (
      <><div>{r.name}</div><div className="text-xs text-slate-500">{r.testTypeName} · {r.methodCode}{r.standardCode ? ` · ${r.standardCode}` : ''}</div></>) },
    { key: 'layout', label: t('resultLayout'), render: (r) => t(LAYOUT_LABEL[r.layout]) },
    { key: 'parameters', label: t('parameters'), render: (r) => r.parameterCount },
    { key: 'status', label: t('status'), render: (r) => <TemplateStatusBadge status={r.status} /> },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">{t('templateListHint')}</p>
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-sm" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input max-w-xs" aria-label={t('status')} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('allStatuses')}</option>
          {Object.entries(TEMPLATE_STATUS_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        {can('testmaster.manage') && <Link to="/test-master/templates/new" className="btn-primary">{t('newTemplate')}</Link>}
      </div>
      <ErrorBox message={list.error ? errorText(list.error) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
    </div>
  );
}
