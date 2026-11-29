import { FormEvent, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, errorText, fetchAll } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Equipment, todayInput } from '../lib/equipment';
import { ReportDetail } from '../lib/reports';
import { VERDICT_LABEL } from '../lib/testmaster';
import { ErrorBox, Field, Modal } from './ui';

interface Options {
  samples: { id: number; sampleCode: string; description: string; requestNumber: string }[];
  engineers: { id: number; fullName: string }[];
}
interface SampleJob { id: number; jobNumber: string; testName: string; status: string; verdict: string | null }

const toggled = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Creates a draft report, or edits `report`. The sample cannot be changed afterwards. */
export function ReportForm({ report, onClose, onSaved }: {
  report?: ReportDetail; onClose: () => void; onSaved: (id: number) => void;
}) {
  const { t, user } = useAuth();
  const [sampleId, setSample] = useState(report ? String(report.sampleId) : '');
  const [form, setForm] = useState({
    engineerId: report ? String(report.engineerId) : '',
    title: report?.title ?? '', labReference: report?.labReference ?? '', ulrNumber: report?.ulrNumber ?? '',
    reportDate: report?.reportDate ?? todayInput(), conclusion: report?.conclusion ?? '', remarks: report?.remarks ?? '',
  });
  const [jobIds, setJobs] = useState<number[]>(report?.jobs.map((j) => j.id) ?? []);
  const [equipmentIds, setEquipment] = useState<number[]>(report?.equipment.map((e) => e.id) ?? []);
  const set = (part: Partial<typeof form>) => setForm((f) => ({ ...f, ...part }));

  const options = useQuery({
    queryKey: ['report-options'], refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Options }>('/reports/form-options')).data,
  });
  const jobs = useQuery({
    queryKey: ['report-sample-jobs', sampleId], enabled: !!sampleId, refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: SampleJob[] }>(`/reports/sample-jobs/${sampleId}`)).data,
  });
  const equipment = useQuery({
    queryKey: ['equipment-options'], queryFn: () => fetchAll<Equipment>('/equipment', {}),
  });

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        engineerId: Number(form.engineerId || user!.id), title: form.title.trim(),
        labReference: form.labReference.trim() || null, ulrNumber: form.ulrNumber.trim() || null,
        reportDate: form.reportDate, conclusion: form.conclusion || null, remarks: form.remarks.trim() || null,
        // A job that was cancelled or reopened meanwhile is dropped only if it is no longer offered.
        jobIds: jobIds.filter((id) => !jobs.data || jobs.data.some((j) => j.id === id)), equipmentIds,
      };
      if (report) {
        await api(`/reports/${report.id}`, 'PUT', { ...body, version: report.version });
        return report.id;
      }
      return (await api<{ data: { id: number } }>('/reports', 'POST', { ...body, sampleId: Number(sampleId) })).data.id;
    },
    onSuccess: onSaved,
  });
  const failure = save.error ?? options.error ?? jobs.error ?? equipment.error;

  return (
    <Modal title={report ? `${t('editReport')} · ${report.reportNumber}` : t('newReport')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        {!report && (
          <Field label={t('samples')}>
            <select className="input" required value={sampleId}
              onChange={(e) => { setSample(e.target.value); setJobs([]); }}>
              <option value="">—</option>
              {options.data?.samples.map((s) => (
                <option key={s.id} value={s.id}>{s.sampleCode} · {s.requestNumber} · {s.description.slice(0, 60)}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('reportTitle')}>
          <input className="input" required minLength={3} maxLength={200} value={form.title}
            onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('labReference')} hint={t('labReferenceHint')}>
            <input className="input" maxLength={60} value={form.labReference} onChange={(e) => set({ labReference: e.target.value })} />
          </Field>
          <Field label={t('ulrNumber')}>
            <input className="input" maxLength={40} value={form.ulrNumber} onChange={(e) => set({ ulrNumber: e.target.value })} />
          </Field>
          <Field label={t('reportDate')}>
            <input className="input" type="date" required max={todayInput()} value={form.reportDate}
              onChange={(e) => set({ reportDate: e.target.value })} />
          </Field>
          <Field label={t('conclusion')}>
            <select className="input" value={form.conclusion} onChange={(e) => set({ conclusion: e.target.value })}>
              <option value="">—</option>
              {Object.entries(VERDICT_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
            </select>
          </Field>
        </div>
        <Field label={t('engineer')}>
          <select className="input" required value={form.engineerId} onChange={(e) => set({ engineerId: e.target.value })}>
            <option value="">—</option>
            {options.data?.engineers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </select>
        </Field>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">{t('coveredJobs')}</legend>
          <p className="mb-1 text-xs text-slate-500">{t('coveredJobsHint')}</p>
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 text-sm">
            {jobs.data?.map((j) => (
              <label key={j.id} className="flex gap-2">
                <input type="checkbox" checked={jobIds.includes(j.id)} onChange={() => setJobs((x) => toggled(x, j.id))} />
                {j.jobNumber} · {j.testName} · {j.verdict ?? j.status}
              </label>
            ))}
            {(!sampleId || (jobs.data && !jobs.data.length)) && <p className="text-slate-500">{t('noRecords')}</p>}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">{t('otherEquipment')}</legend>
          <p className="mb-1 text-xs text-slate-500">{t('otherEquipmentHint')}</p>
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 text-sm">
            {equipment.data?.map((m) => (
              <label key={m.id} className="flex gap-2">
                <input type="checkbox" checked={equipmentIds.includes(m.id)}
                  onChange={() => setEquipment((x) => toggled(x, m.id))} />
                {m.equipmentCode} · {m.name}
              </label>
            ))}
            {equipment.data && !equipment.data.length && <p className="text-slate-500">{t('noRecords')}</p>}
          </div>
        </fieldset>
        <Field label={t('remarks')} hint={t('jobRemarksHint')}>
          <textarea className="input" rows={3} maxLength={2000} value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} />
        </Field>
        <ErrorBox message={failure ? errorText(failure) : ''} />
        <button className="btn-primary" disabled={save.isPending || (!!sampleId && !jobs.data)}>{t('save')}</button>
      </form>
    </Modal>
  );
}
