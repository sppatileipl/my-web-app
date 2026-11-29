import { useAuth } from '../lib/auth';
import { SAMPLE_STATUS_LABEL, SAMPLE_STATUS_STYLE } from '../lib/samples';

export function SampleStatusBadge({ status }: { status: string }) {
  const { t } = useAuth();
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${SAMPLE_STATUS_STYLE[status] ?? ''}`}>
      {SAMPLE_STATUS_LABEL[status] ? t(SAMPLE_STATUS_LABEL[status]) : status}
    </span>
  );
}
