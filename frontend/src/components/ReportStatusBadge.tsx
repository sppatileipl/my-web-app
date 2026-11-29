import { useAuth } from '../lib/auth';
import { REPORT_STATUS_LABEL, REPORT_STATUS_STYLE, ReportStatus } from '../lib/reports';

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const { t } = useAuth();
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${REPORT_STATUS_STYLE[status]}`}>
      {t(REPORT_STATUS_LABEL[status])}
    </span>
  );
}
