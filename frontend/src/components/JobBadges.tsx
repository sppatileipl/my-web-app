import { useAuth } from '../lib/auth';
import { JOB_STATUS_LABEL, JOB_STATUS_STYLE, JobStatus } from '../lib/testjobs';

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const { t } = useAuth();
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${JOB_STATUS_STYLE[status]}`}>
      {t(JOB_STATUS_LABEL[status])}
    </span>
  );
}
