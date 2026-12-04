import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Equipment, todayInput } from '../lib/equipment';
import { ErrorBox, Field } from './ui';

/** The plan of a test job that is made together with a sample. */
export interface JobPlan {
  enabled: boolean; templateId: string; engineerId: string;
  plannedStart: string; plannedEnd: string; equipmentIds: number[]; instructions: string;
}

export const emptyPlan = (): JobPlan => ({
  enabled: false, templateId: '', engineerId: '', plannedStart: todayInput(), plannedEnd: todayInput(),
  equipmentIds: [], instructions: '',
});

/** True when the plan can be sent. */
export const planIsValid = (p: JobPlan) =>
  !p.enabled || (!!p.templateId && !!p.engineerId && p.plannedEnd >= todayInput() && p.plannedEnd >= p.plannedStart);

export const planBody = (p: JobPlan, sampleId: number) => ({
  sampleId, templateId: Number(p.templateId), engineerId: Number(p.engineerId),
  plannedStart: p.plannedStart, plannedEnd: p.plannedEnd, equipmentIds: p.equipmentIds,
  instructions: p.instructions.trim() || null,
});

interface Templates { templates: { id: number; code: string; revision: number; name: string }[] }

/** An optional "schedule the test now" block. Shown only to people who may create test jobs. */
export function JobPlanFields({ value, onChange }: { value: JobPlan; onChange: (plan: JobPlan) => void }) {
  const { t } = useAuth();
  const set = (patch: Partial<JobPlan>) => onChange({ ...value, ...patch });
  const on = value.enabled;
  const templates = useQuery({
    queryKey: ['job-templates'], enabled: on, refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Templates }>('/test-jobs/form-options')).data.templates,
  });
  const engineers = useQuery({
    queryKey: ['job-engineers'], enabled: on,
    queryFn: async () => (await api<{ data: { id: number; fullName: string }[] }>('/test-jobs/engineers')).data,
  });
  const validEnd = value.plannedEnd >= todayInput() && value.plannedEnd >= value.plannedStart;
  // Only machines that are active and stay in calibration until the end date are offered.
  const usable = useQuery({
    queryKey: ['equipment-usable', value.plannedEnd], enabled: on && validEnd, refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Equipment[] }>(`/equipment/usable?on=${value.plannedEnd}`)).data,
  });
  const toggle = (id: number) =>
    set({ equipmentIds: value.equipmentIds.includes(id) ? value.equipmentIds.filter((x) => x !== id) : [...value.equipmentIds, id] });
  const failure = templates.error ?? engineers.error ?? usable.error;
  const offered = new Set((usable.data ?? []).map((e) => e.id));

  return (
    <fieldset className="space-y-3 rounded-md border border-slate-200 p-3 sm:col-span-2">
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={on} onChange={(e) => set({ enabled: e.target.checked })} />
        {t('scheduleTestNow')}
      </label>
      <p className="text-xs text-slate-500">{t('scheduleTestNowHint')}</p>
      {on && (
        <div className="grid gap-3 sm:grid-cols-2">
          <ErrorBox message={failure ? errorText(failure) : ''} />
          <Field label={t('testTemplates')} hint={t('jobTemplateHint')}>
            <select className="input" required value={value.templateId} onChange={(e) => set({ templateId: e.target.value })}>
              <option value="">—</option>
              {templates.data?.map((x) => <option key={x.id} value={x.id}>{x.code} r{x.revision} · {x.name}</option>)}
            </select>
          </Field>
          <Field label={t('engineer')}>
            <select className="input" required value={value.engineerId} onChange={(e) => set({ engineerId: e.target.value })}>
              <option value="">—</option>
              {engineers.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
            </select>
          </Field>
          <Field label={t('plannedStart')}>
            <input className="input" type="date" required value={value.plannedStart} onChange={(e) => set({ plannedStart: e.target.value })} />
          </Field>
          <Field label={t('plannedEnd')}>
            <input className="input" type="date" required min={value.plannedStart > todayInput() ? value.plannedStart : todayInput()}
              value={value.plannedEnd} onChange={(e) => set({ plannedEnd: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <p className="mb-1 text-sm font-medium text-slate-700">{t('equipment')}</p>
            <p className="mb-1 text-xs text-slate-500">{t('jobEquipmentHint')}</p>
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 text-sm">
              {(usable.data ?? []).map((e) => (
                <label key={e.id} className="flex gap-2">
                  <input type="checkbox" checked={value.equipmentIds.includes(e.id)} onChange={() => toggle(e.id)} />
                  {e.equipmentCode} · {e.name}
                </label>
              ))}
              {value.equipmentIds.filter((id) => usable.data && !offered.has(id)).map((id) => (
                <label key={id} className="flex gap-2 text-red-700">
                  <input type="checkbox" checked onChange={() => toggle(id)} />#{id} · {t('notUsableOnDate')}
                </label>
              ))}
              {usable.data && !usable.data.length && <p className="text-slate-500">{t('noRecords')}</p>}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Field label={t('instructions')}>
              <textarea className="input" rows={2} maxLength={2000} value={value.instructions} onChange={(e) => set({ instructions: e.target.value })} />
            </Field>
          </div>
        </div>
      )}
    </fieldset>
  );
}
