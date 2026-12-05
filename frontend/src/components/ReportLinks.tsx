/** Reports of one test job or sample. */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ReportRow } from '../lib/reports';
import { ReportStatusBadge } from './ReportStatusBadge';
import { ErrorBox } from './ui';

export function ReportLinks({ jobId, sampleId }: { jobId?: number; sampleId?: number }) {
  const { t, can } = useAuth();
  const reports = useQuery({
    queryKey: ['reports', 'links', jobId ?? null, sampleId ?? null], enabled: can('reports.view'), refetchOnMount: 'always',
    queryFn: () => api<Page<ReportRow>>(`/reports?${qs({ jobId, sampleId, pageSize: 20, sortDir: 'desc' })}`),
  });
  if (!can('reports.view')) return null;
  return (
    <div className="card space-y-2 p-5 text-sm">
      <h2 className="text-lg font-semibold">{t('testReports')} ({reports.data?.meta.total ?? 0})</h2>
      <ErrorBox message={reports.error ? errorText(reports.error) : ''} />
      {reports.data && !reports.data.data.length && <p className="text-slate-500">{t('noRecords')}</p>}
      {reports.data?.data.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <Link className="link-btn font-mono" to={`/reports/${r.id}`}>{r.reportNumber}</Link>
          <ReportStatusBadge status={r.status} />
          <span>{r.title}{r.labReference ? ` · ${r.labReference}` : ''}</span>
        </div>
      ))}
    </div>
  );
}
