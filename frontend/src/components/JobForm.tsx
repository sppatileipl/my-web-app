import { FormEvent, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, errorText, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { Equipment, todayInput } from '../lib/equipment';
import { JobDetail, JobRow } from '../lib/testjobs';
import { ErrorBox, Field, Modal } from './ui';

interface Options {
  samples: { id: number; sampleCode: string; description: string; requestNumber: string; testsRequired: string }[];
  templates: { id: number; code: string; revision: number; name: string }[];
}

/** Creates a job, or changes the plan of `job`. */
export function JobForm({ job, onClose, onSaved }: { job?: JobDetail; onClose: () => void; onSaved: (id: number) => void }) {
  const { t } = useAuth();
  const [sampleId, setSampleId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [engineerId, setEngineerId] = useState(job ? String(job.engineerId) : '');
  const [plannedStart, setStart] = useState(job?.plannedStart ?? todayInput());
  const [plannedEnd, setEnd] = useState(job && job.plannedEnd >= todayInput() ? job.plannedEnd : todayInput());
  const [equipmentIds, setEquipment] = useState<number[]>(job?.equipment.map((e) => e.id) ?? []);
  const [instructions, setInstructions] = useState(job?.instructions ?? '');

  const options = useQuery({
    queryKey: ['job-options'], enabled: !job, refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Options }>('/test-jobs/form-options')).data,
  });
  const engineers = useQuery({
    queryKey: ['job-engineers'],
    queryFn: async () => (await api<{ data: { id: number; fullName: string }[] }>('/test-jobs/engineers')).data,
  });
  const validEnd = plannedEnd >= todayInput() && plannedEnd >= plannedStart;
  // Only machines that are active and stay in calibration until the end date are offered.
  const usable = useQuery({
    queryKey: ['equipment-usable', plannedEnd], enabled: validEnd, refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Equipment[] }>(`/equipment/usable?on=${plannedEnd}`)).data,
  });
  const conflictParams = {
    from: plannedStart, to: plannedEnd, engineerId: engineerId || undefined,
    equipmentIds: equipmentIds.join(',') || undefined, excludeJobId: job?.id,
  };
  const conflicts = useQuery({
    queryKey: ['job-conflicts', conflictParams], enabled: validEnd && !!(engineerId || equipmentIds.length),
    queryFn: async () => (await api<{ data: JobRow[] }>(`/test-jobs/conflicts?${qs(conflictParams)}`)).data,
  });

  const save = useMutation({
    mutationFn: async () => {
      const plan = {
        engineerId: Number(engineerId), plannedStart, plannedEnd, equipmentIds, instructions: instructions.trim() || null,
      };
      if (job) {
        await api(`/test-jobs/${job.id}`, 'PUT', { ...plan, version: job.version });
        return job.id;
      }
      return (await api<{ data: { id: number } }>('/test-jobs', 'POST',
        { ...plan, sampleId: Number(sampleId), templateId: Number(templateId) })).data.id;
    },
    onSuccess: onSaved,
  });

  const offered = new Map<number, string>((usable.data ?? []).map((e) => [e.id, `${e.equipmentCode} · ${e.name}`]));
  const blocked = usable.data ? equipmentIds.filter((id) => !offered.has(id)) : [];
  const nameOfBlocked = (id: number) => job?.equipment.find((e) => e.id === id)?.equipmentCode ?? `#${id}`;
  const toggle = (id: number) =>
    setEquipment((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  const sample = options.data?.samples.find((s) => s.id === Number(sampleId));
  const failure = save.error ?? options.error ?? engineers.error ?? usable.error;

  return (
    <Modal title={job ? `${t('editPlan')} · ${job.jobNumber}` : t('newJob')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        {!job && (
          <>
            <Field label={t('samples')} hint={sample ? `${t('testsRequired')}: ${sample.testsRequired}` : t('jobSampleHint')}>
              <select className="input" required value={sampleId} onChange={(e) => setSampleId(e.target.value)}>
                <option value="">—</option>
                {options.data?.samples.map((s) => (
                  <option key={s.id} value={s.id}>{s.sampleCode} · {s.requestNumber} · {s.description.slice(0, 60)}</option>
                ))}
              </select>
            </Field>
            <Field label={t('testTemplates')} hint={t('jobTemplateHint')}>
              <select className="input" required value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">—</option>
                {options.data?.templates.map((x) => (
                  <option key={x.id} value={x.id}>{x.code} r{x.revision} · {x.name}</option>
                ))}
              </select>
            </Field>
          </>
        )}
        <Field label={t('engineer')}>
          <select className="input" required value={engineerId} onChange={(e) => setEngineerId(e.target.value)}>
            <option value="">—</option>
            {engineers.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('plannedStart')}>
            <input className="input" type="date" required value={plannedStart} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label={t('plannedEnd')}>
            <input className="input" type="date" required min={plannedStart > todayInput() ? plannedStart : todayInput()}
              value={plannedEnd} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">{t('equipment')}</legend>
          <p className="mb-1 text-xs text-slate-500">{t('jobEquipmentHint')}</p>
          <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 text-sm">
            {[...offered].map(([id, label]) => (
              <label key={id} className="flex gap-2">
                <input type="checkbox" checked={equipmentIds.includes(id)} onChange={() => toggle(id)} />{label}
              </label>
            ))}
            {blocked.map((id) => (
              <label key={id} className="flex gap-2 text-red-700">
                <input type="checkbox" checked onChange={() => toggle(id)} />{nameOfBlocked(id)} · {t('notUsableOnDate')}
              </label>
            ))}
            {usable.data && !offered.size && !blocked.length && <p className="text-slate-500">{t('noRecords')}</p>}
          </div>
        </fieldset>
        {!!conflicts.data?.length && (
          <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
            <p className="font-medium">{t('overlapWarning')}</p>
            {conflicts.data.map((c) => (
              <p key={c.id}>{c.jobNumber}: {showDate(c.plannedStart)} – {showDate(c.plannedEnd)} · {c.engineerName}
                {c.equipment.length ? ` · ${c.equipment.map((e) => e.equipmentCode).join(', ')}` : ''}</p>
            ))}
          </div>
        )}
        <Field label={t('instructions')}>
          <textarea className="input" rows={3} maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        </Field>
        <ErrorBox message={failure ? errorText(failure) : ''} />
        <button className="btn-primary" disabled={save.isPending || !validEnd}>{t('save')}</button>
      </form>
    </Modal>
  );
}
