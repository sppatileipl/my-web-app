import { useAuth } from '../lib/auth';
import { TEMPLATE_STATUS_LABEL, TEMPLATE_STATUS_STYLE, Verdict, VERDICT_LABEL, VERDICT_STYLE } from '../lib/testmaster';

const badge = 'inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium';

export function TemplateStatusBadge({ status }: { status: string }) {
  const { t } = useAuth();
  return <span className={`${badge} ${TEMPLATE_STATUS_STYLE[status] ?? ''}`}>{t(TEMPLATE_STATUS_LABEL[status] ?? 'status')}</span>;
}

export function VerdictBadge({ verdict }: { verdict: Verdict | null }) {
  const { t } = useAuth();
  return verdict ? <span className={`${badge} ${VERDICT_STYLE[verdict]}`}>{t(VERDICT_LABEL[verdict])}</span> : null;
}
