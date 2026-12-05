/** Issued reports of the test requests a user may see. Departments use this page. */
import { useEffect, useState } from 'react';
import { useFileViewer } from '../components/FileViewer';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDateTime } from '../lib/requests';
import { IssuedReport, ISSUED_STATE_LABEL } from '../lib/reports';
import { Column, DataTable } from '../components/DataTable';
import { VerdictBadge } from '../components/TestMasterBadges';
import { ErrorBox, useDebounced } from '../components/ui';

const STATE_STYLE: Record<IssuedReport['state'], string> = {
  CURRENT: 'bg-emerald-100 text-emerald-800', UNDER_REVISION: 'bg-amber-100 text-amber-800',
  WITHDRAWN: 'bg-red-100 text-red-800',
};

export function IssuedReportsPage() {
  const { t } = useAuth();
  // The global search opens this page with the report number already filled in.
  const [params] = useSearchParams();
  const asked = (params.get('search') ?? '').slice(0, 100);
  const [search, setSearch] = useState(asked);
  const [page, setPage] = useState(1);
  useEffect(() => { setSearch(asked); setPage(1); }, [asked]);
  const term = useDebounced(search);
  const list = useQuery({
    queryKey: ['issued-reports', term, page], refetchOnMount: 'always',
    queryFn: () => api<Page<IssuedReport>>(`/issued-reports?${qs({ search: term, page, pageSize: 20 })}`),
  });
  const viewer = useFileViewer();
  const download = useMutation({
    mutationFn: (f: { reportId: number; id: number; name: string }) =>
      viewer.open(`/issued-reports/${f.reportId}/files/${f.id}`, f.name),
  });

  const columns: Column<IssuedReport>[] = [
    { key: 'number', label: t('reportNumber'), render: (r) => (
      <><div className="whitespace-nowrap font-mono">{r.reportNumber}</div>
        <div className="text-xs text-slate-500">{t('issueNumber')} {r.issueNo}</div></>) },
    { key: 'title', label: t('reportTitle'), render: (r) => (
      <><div>{r.title}</div>
        <div className="text-xs text-slate-500">{r.sampleCode} · {r.requestNumber}</div>
        {r.revisionReason && <div className="text-xs text-slate-600">{t('revisionReason')}: {r.revisionReason}</div>}</>) },
    { key: 'conclusion', label: t('conclusion'), render: (r) => <VerdictBadge verdict={r.conclusion} /> },
    { key: 'issued', label: t('issuedOn'), render: (r) => (
      <><div className="whitespace-nowrap">{showDateTime(r.issuedAt)}</div>
        <div className="text-xs text-slate-500">{t('approvedByLabel')}: {r.approvedBy}</div></>) },
    { key: 'state', label: t('status'), render: (r) => (
      <><span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE_STYLE[r.state]}`}>
        {t(ISSUED_STATE_LABEL[r.state])}</span>
        {r.state === 'UNDER_REVISION' && <div className="mt-1 text-xs text-amber-800">{t('underRevisionNote')}</div>}
        {r.withdrawnReason && <div className="mt-1 text-xs text-red-800">{r.withdrawnReason}</div>}</>) },
    { key: 'files', label: t('download'), render: (r) => (r.files.length ? r.files.map((f) => (
      <div key={f.id}>
        <button type="button" className="link-btn break-all text-left" disabled={download.isPending}
          onClick={() => download.mutate({ reportId: r.id, id: f.id, name: f.name })}>{f.name}</button>
      </div>)) : '—') },
  ];
  const failure = list.error ?? download.error;

  return (
    <div className="space-y-4">
      <h1 className="page-title">{t('issuedReports')}</h1>
      <div className="card p-3">
        <input className="input sm:max-w-sm" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')}
          value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy="" sortDir="desc" onSort={() => {}} />
    </div>
  );
}
