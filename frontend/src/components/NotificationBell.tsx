/** Header link to the notification center, with the number of unread notifications. */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

export function NotificationBell() {
  const { t, user } = useAuth();
  // The user id is part of the key, so another person's count is never shown after signing in again.
  const query = useQuery({
    queryKey: ['notification-count', user!.id], refetchInterval: 60_000, refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: { unread: number } }>('/notifications/unread-count')).data.unread,
  });
  const unread = query.data ?? 0;
  return (
    <Link to="/notifications" className="relative rounded-md p-2 text-slate-700 hover:bg-slate-100"
      aria-label={`${t('notifications')}: ${unread} ${t('unread')}`} title={t('notifications')}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 0 0 4 0" />
      </svg>
      {unread > 0 && (
        <span className="absolute -right-1 -top-1 min-w-[1.25rem] rounded-full bg-red-600 px-1 text-center text-xs font-semibold text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}
