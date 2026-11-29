import { FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Entries, Evaluation, Template } from '../lib/testmaster';
import { GridRow, newRow, ResultGrid } from './ResultGrid';
import { VerdictBadge } from './TestMasterBadges';
import { ErrorBox } from './ui';

export function TemplateTryOut({ template }: { template: Template }) {
  const { t } = useAuth();
  const initial = () => (template.defaultRows.length ? template.defaultRows : ['1']).map(newRow);
  const [common, setCommon] = useState<Entries>({});
  const [rows, setRows] = useState<GridRow[]>(initial);
  const [result, setResult] = useState<Evaluation | null>(null);
  const run = useMutation({
    mutationFn: async () => (await api<{ data: Evaluation }>(`/test-templates/${template.id}/evaluate`, 'POST', {
      common, rows: rows.map((r) => ({ label: r.label, values: r.values })),
    })).data,
    onSuccess: setResult,
  });
  // An old result must never sit beside changed readings.
  const changed = () => { setResult(null); run.reset(); };
  const name = (key: string) => template.parameters.find((p) => p.key === key)?.name ?? key;

  return (
    <form className="card space-y-4 p-4" onSubmit={(e: FormEvent) => { e.preventDefault(); run.mutate(); }}>
      <div>
        <h2 className="text-lg font-semibold">{t('tryTemplate')}</h2>
        <p className="text-sm text-slate-600">{t('tryTemplateHint')}</p>
      </div>
      <ResultGrid layout={template.layout} rowHeading={template.rowHeading} parameters={template.parameters}
        common={common} rows={rows} result={result}
        onCommon={(v) => { setCommon(v); changed(); }} onRows={(v) => { setRows(v); changed(); }} />
      <ErrorBox message={run.error ? errorText(run.error) : ''} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={run.isPending}>{t('calculate')}</button>
        <button type="button" className="btn-secondary" onClick={() => { setCommon({}); setRows(initial()); changed(); }}>
          {t('clearValues')}
        </button>
      </div>

      {result && (
        <div role="status" className="space-y-3 border-t border-slate-200 pt-3">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {t('overallVerdict')}: {result.verdict ? <VerdictBadge verdict={result.verdict} /> : '—'}
            {!result.complete && <span className="text-amber-700">{t('incomplete')} ({result.missing.length})</span>}
          </p>
          {result.stats.length > 0 && (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left">
                  <tr>
                    {[t('parameter'), t('readings'), t('average'), t('minimum'), t('maximum'), t('deviation'), '%', t('notAveraged')]
                      .map((h) => <th key={h} className="px-2 py-2">{h}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.stats.map((s) => (
                    <tr key={s.key}>
                      <td className="px-2 py-1">{name(s.key)}</td>
                      {[s.count, s.average, s.minimum, s.maximum, s.deviation ?? '—', s.deviationPercent ?? '—', s.excluded]
                        .map((v, i) => <td key={i} className="px-2 py-1 font-mono">{v}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
