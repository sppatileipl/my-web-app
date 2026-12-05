/** Test jobs that used a machine, newest first. */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { JobRow } from '../lib/testjobs';
import { JobStatusBadge } from './JobBadges';
import { ErrorBox } from './ui';

export function EquipmentUsage({ equipmentId }: { equipmentId: number }) {
  const { t, can } = useAuth();
  const jobs = useQuery({
    queryKey: ['test-jobs', 'equipment', equipmentId], enabled: can('jobs.view'), refetchOnMount: 'always',
    queryFn: () => api<Page<JobRow>>(`/test-jobs?${qs({ equipmentId, pageSize: 20, sortDir: 'desc' })}`),
  });
  if (!can('jobs.view')) return null;
  return (
    <div className="card space-y-2 p-5 text-sm">
      <h2 className="text-lg font-semibold">{t('usageHistory')} ({jobs.data?.meta.total ?? 0})</h2>
      <ErrorBox message={jobs.error ? errorText(jobs.error) : ''} />
      {jobs.data && !jobs.data.data.length && <p className="text-slate-500">{t('noRecords')}</p>}
      {jobs.data?.data.map((j) => (
        <div key={j.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <Link className="link-btn font-mono" to={`/test-jobs/${j.id}`}>{j.jobNumber}</Link>
          <JobStatusBadge status={j.status} />
          <span>{j.testName} · {j.sampleCode} · {showDate(j.plannedStart)} – {showDate(j.plannedEnd)}</span>
        </div>
      ))}
    </div>
  );
}
