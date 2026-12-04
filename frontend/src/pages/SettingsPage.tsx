/** Personal preferences for everyone; report texts and reminder periods for those who may change them. */
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDateTime } from '../lib/requests';
import { LanguageSwitch } from '../components/Layout';
import { ErrorBox, Field, Notice } from '../components/ui';
import { Key } from '../i18n/translations';

interface Setting {
  key: string; value: string | number; isDefault: boolean;
  rules: { max: number; required?: boolean; min?: number };
  changedBy: string | null; changedAt: string | null;
}

const LABELS: Record<string, Key> = {
  'report.companyName': 'setCompanyName', 'report.labName': 'setLabName', 'report.address': 'setAddress',
  'report.formatNo': 'setFormatNo', 'report.amendment': 'setAmendment', 'report.disclaimer': 'setDisclaimer',
  'report.decisionRule': 'setDecisionRule', 'report.nablCertificate': 'setNablCertificate', 'report.nablNote': 'setNablNote', 'report.nablAmendment': 'setNablAmendment', 'reminders.testDueDays': 'setTestDueDays',
  'reminders.calibrationDueDays': 'setCalibrationDueDays', 'reminders.maintenanceDueDays': 'setMaintenanceDueDays',
};

export function SettingsPage() {
  const { t, can } = useAuth();
  return (
    <div className="max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold">{t('settings')}</h1>
      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">{t('myPreferences')}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">{t('language')}</span>
          <LanguageSwitch />
          <Link className="link-btn" to="/change-password">{t('changePassword')}</Link>
        </div>
      </section>
      {can('settings.manage') && <SystemSettings />}
    </div>
  );
}

function SystemSettings() {
  const { t, user } = useAuth();
  const client = useQueryClient();
  // Only fields the user changed are sent, so another administrator's other changes are not overwritten.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const query = useQuery({
    queryKey: ['settings', user!.id], refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Setting[] }>('/settings')).data,
  });
  const save = useMutation({
    mutationFn: (values: Record<string, string | null>) => api('/settings', 'PATCH', { values }),
    onSuccess: async (_data, values) => {
      await client.invalidateQueries({ queryKey: ['settings'] });
      client.invalidateQueries({ queryKey: ['dashboard'] });
      setEdits((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !(key in values))));
    },
  });
  const edit = (key: string, value: string) => { save.reset(); setEdits({ ...edits, [key]: value }); };
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(edits); };
  const failure = query.error ?? save.error;

  const field = (s: Setting) => {
    const value = edits[s.key] ?? String(s.value);
    const label = LABELS[s.key] ? t(LABELS[s.key]) : s.key;
    return (
      <div key={s.key}>
        <Field label={label}>
          {s.rules.min !== undefined ? (
            <input type="number" className="input w-32" min={s.rules.min} max={s.rules.max} step={1} required
              value={value} onChange={(e) => edit(s.key, e.target.value)} />
          ) : s.rules.max > 150 ? (
            <textarea className="input" rows={s.rules.max > 300 ? 5 : 2} maxLength={s.rules.max} required={s.rules.required}
              value={value} onChange={(e) => edit(s.key, e.target.value)} />
          ) : (
            <input className="input" maxLength={s.rules.max} required={s.rules.required}
              value={value} onChange={(e) => edit(s.key, e.target.value)} />
          )}
        </Field>
        <p className="mt-1 text-xs text-slate-500">
          {s.isDefault ? t('defaultValue') : `${t('lastChangedBy')} ${s.changedBy} · ${showDateTime(s.changedAt!)}`}
          {!s.isDefault && (
            <button type="button" className="link-btn ml-3 text-xs" disabled={save.isPending}
              onClick={() => { if (window.confirm(`${label}: ${t('confirmReset')}`)) save.mutate({ [s.key]: null }); }}>
              {t('resetDefault')}
            </button>
          )}
        </p>
      </div>
    );
  };
  const group = (prefix: string) => query.data?.filter((s) => s.key.startsWith(prefix)).map(field);

  return (
    <form onSubmit={submit} className="space-y-5">
      <ErrorBox message={failure ? errorText(failure) : ''} />
      {query.isLoading && <p className="text-slate-500">{t('loading')}</p>}
      {query.data && (
        <>
          <section className="card space-y-4 p-4">
            <h2 className="font-semibold">{t('reportTexts')}</h2>
            <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{t('reportTextsHint')}</p>
            {group('report.')}
          </section>
          <section className="card space-y-4 p-4">
            <h2 className="font-semibold">{t('reminderPeriods')}</h2>
            <p className="text-sm text-slate-500">{t('reminderPeriodsHint')}</p>
            {group('reminders.')}
          </section>
          <Notice message={save.isSuccess ? t('settingsSaved') : ''} />
          <button type="submit" className="btn-primary" disabled={save.isPending || !Object.keys(edits).length}>{t('saveChanges')}</button>
        </>
      )}
    </form>
  );
}
