/** Notification center: the signed-in user's own notifications. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate, showDateTime } from '../lib/requests';
import { AppNotification, NOTIFICATION_TEXT } from '../lib/notifications';
import { ErrorBox } from '../components/ui';

const PAGE_SIZE = 20;

export function NotificationsPage() {
  const { t, user } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['notifications', user!.id, unreadOnly, page], refetchOnMount: 'always', refetchInterval: 60_000,
    queryFn: () => api<Page<AppNotification>>(
      `/notifications?${qs({ unread: String(unreadOnly), page, pageSize: PAGE_SIZE })}`),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ['notifications'] });
    client.invalidateQueries({ queryKey: ['notification-count'] });
  };
  const readAll = useMutation({
    mutationFn: () => api('/notifications/read-all', 'POST', {}), onSuccess: () => { setPage(1); refresh(); },
  });
  const read = useMutation({ mutationFn: (id: number) => api(`/notifications/${id}/read`, 'POST', {}), onSuccess: refresh });

  const message = (n: AppNotification) => {
    const key = NOTIFICATION_TEXT[n.type];
    if (!key) return `${n.type} ${n.params.number ?? ''}`;
    return t(key)
      .replace('{number}', n.params.number ?? '')
      .replace('{date}', n.params.date ? showDate(n.params.date) : '');
  };
  const open = (n: AppNotification) => {
    if (!n.readAt) read.mutate(n.id);
    navigate(n.link);
  };
  const total = list.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const failure = list.error ?? readAll.error ?? read.error;

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('notifications')}</h1>
        <button className="btn-secondary" disabled={readAll.isPending} onClick={() => readAll.mutate()}>{t('markAllRead')}</button>
      </div>
      <label className="flex gap-2 text-sm">
        <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} />
        {t('unreadOnly')}
      </label>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <ul className="card divide-y divide-slate-100">
        {list.data?.data.map((n) => (
          <li key={n.id} className={n.readAt ? '' : 'bg-sky-50'}>
            <button type="button" className="block w-full px-4 py-3 text-left hover:bg-slate-50" onClick={() => open(n)}>
              <span className={`block text-sm ${n.readAt ? '' : 'font-semibold'}`}>
                {!n.readAt && <span className="sr-only">{t('unread')}: </span>}{message(n)}
              </span>
              <span className="block text-xs text-slate-500">{showDateTime(n.createdAt)}</span>
            </button>
          </li>
        ))}
        {!list.data?.data.length && (
          <li className="px-4 py-8 text-center text-sm text-slate-500">{list.isLoading ? t('loading') : t('noRecords')}</li>
        )}
      </ul>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-slate-500">{total} {t('records')} · {page}/{pages}</span>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('previous')}</button>
          <button type="button" className="btn-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('next')}</button>
        </div>
      </div>
    </div>
  );
}
