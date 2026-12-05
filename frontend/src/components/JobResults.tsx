/** Result entry. Verdicts and calculated values always come from the server. */
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { JobDetail } from '../lib/testjobs';
import { Entries } from '../lib/testmaster';
import { GridRow, newRow, ResultGrid } from './ResultGrid';
import { VerdictBadge } from './TestMasterBadges';
import { ErrorBox, Field, Notice } from './ui';

const toState = (job: JobDetail) => ({
  version: job.version,
  common: job.input.common as Entries,
  rows: job.input.rows.map((r): GridRow => ({ ...newRow(r.label), values: r.values })),
  remarks: job.remarks ?? '',
});

interface Props {
  job: JobDetail;
  /** Lets the page hold back other actions while readings are not saved. */
  onDirty: (dirty: boolean) => void;
  onSaved: () => Promise<unknown>;
}

export function JobResults({ job, onDirty, onSaved }: Props) {
  const { t } = useAuth();
  const [state, setState] = useState(() => toState(job));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const dirtyRef = useRef(false);

  const mark = (value: boolean) => { dirtyRef.current = value; setDirty(value); onDirty(value); };
  // Newer data replaces the screen only when nothing typed here would be lost.
  useEffect(() => {
    if (!dirtyRef.current) setState(toState(job));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new version may replace the screen
  }, [job.version]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (part: Partial<typeof state>) => { setState((s) => ({ ...s, ...part })); setSaved(false); mark(true); };
  const save = useMutation({
    mutationFn: () => api(`/test-jobs/${job.id}/results`, 'PUT', {
      common: state.common, rows: state.rows.map((r) => ({ label: r.label.trim(), values: r.values })),
      remarks: state.remarks.trim() || null, version: state.version,
    }),
    onSuccess: async () => { mark(false); setSaved(true); await onSaved(); },
  });
  const discard = () => { setState(toState(job)); save.reset(); mark(false); };

  const editable = job.actions.enterResults;
  const result = dirty ? null : job.evaluation;
  const name = (key: string) => job.parameters.find((p) => p.key === key)?.name ?? key;

  return (
    <form className="card space-y-4 p-5" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{t('results')}</h2>
        {!dirty && <>{t('overallVerdict')}: {job.verdict ? <VerdictBadge verdict={job.verdict} /> : '—'}</>}
        {!dirty && !job.evaluation.complete && (
          <span className="text-sm text-amber-700">{t('incomplete')} ({job.evaluation.missing.length})</span>
        )}
      </div>
      {!editable && job.status === 'SCHEDULED' && <p className="text-sm text-slate-600">{t('startToEnter')}</p>}
      <fieldset disabled={!editable || save.isPending}>
        <ResultGrid layout={job.layout} rowHeading={job.rowHeading} parameters={job.parameters}
          common={state.common} rows={state.rows} result={result}
          onCommon={(common) => change({ common })} onRows={(rows) => change({ rows })} />
        <div className="mt-4">
          <Field label={t('remarks')} hint={t('jobRemarksHint')}>
            <textarea className="input" rows={3} maxLength={2000} value={state.remarks}
              onChange={(e) => change({ remarks: e.target.value })} />
          </Field>
        </div>
      </fieldset>
      <ErrorBox message={save.error ? errorText(save.error) : ''} />
      <Notice message={saved && !dirty ? t('draftSaved') : ''} />
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" disabled={!dirty || save.isPending}>{t('saveDraft')}</button>
          {dirty && <button type="button" className="btn-secondary" onClick={discard}>{t('discardChanges')}</button>}
          {dirty && <span className="text-sm text-amber-700">{t('unsavedChanges')}</span>}
        </div>
      )}
      {result && result.stats.length > 0 && (
        <div className="overflow-x-auto border-t border-slate-200 pt-3">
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
    </form>
  );
}
