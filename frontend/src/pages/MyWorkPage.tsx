/** The lists of things waiting for the signed-in person. */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { MyWork, showDay, WORK_LABEL } from '../lib/workspace';
import { ErrorBox } from '../components/ui';

export function MyWorkPage() {
  const { t } = useAuth();
  const work = useQuery({
    queryKey: ['my-work'], gcTime: 0, refetchOnMount: 'always', refetchInterval: 60_000,
    queryFn: () => api<{ data: MyWork }>('/my-work'),
  });
  const sections = work.data?.data.sections ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{t('myWork')}</h1>
          <p className="text-sm text-slate-500">{t('myWorkNote')}</p>
        </div>
        <button type="button" className="btn-secondary" disabled={work.isFetching} onClick={() => work.refetch()}>
          {t('refresh')}</button>
      </div>
      <ErrorBox message={work.error ? errorText(work.error) : ''} />
      {work.isLoading && <p className="text-sm text-slate-500" role="status">{t('loading')}</p>}
      {work.isSuccess && !sections.length && <p className="card p-6 text-center text-slate-600">{t('nothingWaiting')}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {sections.map((s) => (
          <section key={s.key} className="card overflow-hidden">
            <h2 className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 font-semibold">
              <span>{t(WORK_LABEL[s.key])}</span>
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-sm text-sky-800">
                {s.count}{s.atLeast ? '+' : ''}</span>
            </h2>
            <ul className="divide-y divide-slate-100">
              {s.items.map((item) => (
                <li key={item.id}>
                  <Link to={item.to} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm hover:bg-sky-50">
                    <span className="min-w-0">
                      <span className="font-mono font-medium text-sky-700">{item.ref}</span>
                      <span className="block break-words text-slate-700">{item.title}</span>
                    </span>
                    {item.due && (
                      <span className={`shrink-0 text-right text-xs ${item.overdue ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
                        {item.overdue ? t('overdue') : t('dueOn')}<br />{showDay(item.due)}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
            {s.count > s.items.length && (
              <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
                {t('showingOldest')} {s.items.length} / {s.count}{s.atLeast ? '+' : ''}</p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
