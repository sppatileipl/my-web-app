import { useAuth } from '../lib/auth';
import { PRIORITY_LABEL, PRIORITY_STYLE, STATUS_LABEL, STATUS_STYLE } from '../lib/requests';

export function RequestStatusBadge({ status }: { status: string }) {
  const { t } = useAuth();
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? ''}`}>
      {STATUS_LABEL[status] ? t(STATUS_LABEL[status]) : status}
    </span>
  );
}

export function PriorityText({ priority }: { priority: string }) {
  const { t } = useAuth();
  return <span className={PRIORITY_STYLE[priority]}>{PRIORITY_LABEL[priority] ? t(PRIORITY_LABEL[priority]) : priority}</span>;
}
