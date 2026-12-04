/** Downloads one report as Excel, CSV or PDF. */
import { useMutation } from '@tanstack/react-query';
import { downloadFile, errorText, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ErrorBox } from './ui';

const FORMATS = [['xlsx', 'Excel'], ['csv', 'CSV'], ['pdf', 'PDF']] as const;

export function ExportButtons({ dataset, from, to }: { dataset: string; from?: string; to?: string }) {
  const { t } = useAuth();
  const download = useMutation({
    mutationFn: (format: string) => downloadFile(
      `/analytics/export/${dataset}?${qs({ format, from, to })}`, `testlab-${dataset}.${format}`),
  });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {FORMATS.map(([format, name]) => (
          <button key={format} type="button" className="btn-secondary" disabled={download.isPending}
            onClick={() => download.mutate(format)}>{name}</button>
        ))}
        {download.isPending && <span role="status" className="text-sm text-slate-500">{t('preparingFile')}</span>}
      </div>
      <ErrorBox message={download.error ? errorText(download.error) : ''} />
    </div>
  );
}
