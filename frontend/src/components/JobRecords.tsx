/** Check points and files of a job. */
import { useFileViewer } from './FileViewer';
import { ChangeEvent, FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { todayInput } from '../lib/equipment';
import { CONDITION_LABEL, JobDetail } from '../lib/testjobs';
import { ErrorBox } from './ui';

interface Props { job: JobDetail; locked: boolean; onChanged: () => Promise<unknown> }
const blank = () => ({ loggedOn: todayInput(), counter: '', condition: 'OK', remarks: '' });

export function JobCheckPoints({ job, locked, onChanged }: Props) {
  const { t } = useAuth();
  const [form, setForm] = useState(blank);
  const add = useMutation({
    mutationFn: () => api(`/test-jobs/${job.id}/logs`, 'POST', {
      loggedOn: form.loggedOn, counter: form.counter.trim() === '' ? null : Number(form.counter),
      condition: form.condition, remarks: form.remarks.trim(),
    }),
    onSuccess: async () => { setForm(blank()); await onChanged(); },
  });
  const remove = useMutation({
    mutationFn: (logId: number) => api(`/test-jobs/${job.id}/logs/${logId}`, 'DELETE'),
    onSuccess: onChanged,
  });
  const failure = add.error ?? remove.error;
  const busy = add.isPending || remove.isPending;

  return (
    <div className="card space-y-3 p-5">
      <h2 className="text-lg font-semibold">{t('checkPoints')}</h2>
      <p className="text-sm text-slate-600">{t('checkPointHint')}</p>
      {job.logs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>{[t('date'), t('cycleCount'), t('conditionSeen'), t('remarks'), t('recordedBy'), ''].map((h, i) => (
                <th key={i} className="px-2 py-2">{h}</th>))}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {job.logs.map((l) => (
                <tr key={l.id} className={l.condition === 'NOT_OK' ? 'bg-red-50' : ''}>
                  <td className="whitespace-nowrap px-2 py-1">{showDate(l.loggedOn)}</td>
                  <td className="px-2 py-1 font-mono">{l.counter ?? '—'}</td>
                  <td className="px-2 py-1">{t(CONDITION_LABEL[l.condition])}</td>
                  <td className="px-2 py-1">{l.remarks}</td>
                  <td className="px-2 py-1">{l.createdBy}</td>
                  <td className="px-2 py-1">
                    {job.actions.enterResults && (
                      <button type="button" className="link-btn !text-red-700" disabled={locked || busy}
                        onClick={() => window.confirm(t('confirmRemove')) && remove.mutate(l.id)}>{t('removeItem')}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {job.actions.enterResults && (
        <form className="grid gap-2 sm:grid-cols-5" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
          <input className="input" type="date" required max={todayInput()} aria-label={t('date')} value={form.loggedOn}
            onChange={(e) => setForm({ ...form, loggedOn: e.target.value })} />
          <input className="input" type="number" min={0} step={1} placeholder={t('cycleCount')} aria-label={t('cycleCount')}
            value={form.counter} onChange={(e) => setForm({ ...form, counter: e.target.value })} />
          <select className="input" aria-label={t('conditionSeen')} value={form.condition}
            onChange={(e) => setForm({ ...form, condition: e.target.value })}>
            {Object.entries(CONDITION_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
          </select>
          <input className="input" required minLength={2} maxLength={500} placeholder={t('remarks')} aria-label={t('remarks')}
            value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          <button className="btn-secondary" disabled={locked || busy}>{t('addCheckPoint')}</button>
        </form>
      )}
      <ErrorBox message={failure ? errorText(failure) : ''} />
    </div>
  );
}

export function JobFiles({ job, locked, onChanged }: Props) {
  const viewer = useFileViewer();
  const { t } = useAuth();
  const upload = useMutation({
    mutationFn: (files: File[]) => {
      const form = new FormData();
      for (const f of files) form.append('files', f);
      return api(`/test-jobs/${job.id}/attachments`, 'POST', form);
    },
    onSuccess: onChanged,
  });
  const remove = useMutation({
    mutationFn: (fileId: number) => api(`/test-jobs/${job.id}/attachments/${fileId}`, 'DELETE'),
    onSuccess: onChanged,
  });
  const download = useMutation({
    mutationFn: (a: { id: number; name: string }) => viewer.open(`/test-jobs/${job.id}/attachments/${a.id}`, a.name),
  });
  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) upload.mutate(files);
  };
  const failure = upload.error ?? remove.error ?? download.error;

  return (
    <div className="card space-y-3 p-5">
      <h2 className="text-lg font-semibold">{t('resultFiles')}</h2>
      {!job.attachments.length && <p className="text-sm text-slate-500">{t('noRecords')}</p>}
      {job.attachments.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2 text-sm">
          <button type="button" className="link-btn" onClick={() => download.mutate(a)}>{a.name}</button>
          <span className="text-slate-500">{Math.ceil(a.sizeBytes / 1024)} KB · {a.uploadedBy}</span>
          {job.actions.attach && (
            <button type="button" className="link-btn !text-red-700" disabled={locked || remove.isPending}
              onClick={() => window.confirm(t('confirmRemove')) && remove.mutate(a.id)}>{t('removeItem')}</button>
          )}
        </div>
      ))}
      {job.actions.attach && (
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">{t('resultFilesHint')}</span>
          <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.doc,.xls,.csv"
            disabled={locked || upload.isPending} onChange={choose} />
        </label>
      )}
      <ErrorBox message={failure ? errorText(failure) : ''} />
    </div>
  );
}
