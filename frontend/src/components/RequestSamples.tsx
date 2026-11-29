import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, Page } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Sample } from '../lib/samples';
import { SampleStatusBadge } from './SampleStatusBadge';
import { ErrorBox } from './ui';

/** Samples section on the test request page. */
export function RequestSamples({ requestId, requestStatus }: { requestId: number; requestStatus: string }) {
  const { t, can } = useAuth();
  const query = useQuery({
    queryKey: ['samples', 'request', requestId], enabled: can('samples.view'), refetchOnMount: 'always',
    queryFn: () => api<Page<Sample>>(`/samples?requestId=${requestId}&pageSize=100&sortBy=sampleCode&sortDir=asc`),
  });
  if (!can('samples.view')) return null;
  const receivable = ['SUBMITTED_TO_LAB', 'SAMPLE_RECEIVED'].includes(requestStatus);
  return (
    <section className="card space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('samples')}</h2>
        {receivable && can('samples.manage') && (
          <Link to={`/samples/new?requestId=${requestId}`} className="btn-primary">{t('registerSample')}</Link>
        )}
      </div>
      <ErrorBox message={query.error ? errorText(query.error) : ''} />
      {query.data && !query.data.data.length && <p className="text-sm text-slate-500">{t('noRecords')}</p>}
      <ul className="divide-y divide-slate-100">
        {query.data?.data.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span><Link to={`/samples/${s.id}`} className="link-btn font-mono">{s.sampleCode}</Link> · {s.quantity} {s.unit}</span>
            <SampleStatusBadge status={s.status} />
          </li>
        ))}
      </ul>
    </section>
  );
}
