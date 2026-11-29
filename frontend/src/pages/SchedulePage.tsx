/** Month view of planned tests. Weeks start on Monday. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, fetchAll, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate } from '../lib/requests';
import { Equipment, todayInput } from '../lib/equipment';
import { JOB_STATUS_STYLE, JobRow } from '../lib/testjobs';
import { JobStatusBadge } from '../components/JobBadges';
import { ErrorBox } from '../components/ui';

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function shiftMonth(month: string, step: number) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
}

export function SchedulePage() {
  const { t, lang, can } = useAuth();
  const [month, setMonth] = useState(() => todayInput().slice(0, 7));
  const [selected, setSelected] = useState(todayInput());
  const [engineerId, setEngineer] = useState('');
  const [equipmentId, setEquipment] = useState('');

  const first = `${month}-01`;
  const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i - offset));
  const params = { from: days[0], to: days[41], engineerId: engineerId || undefined, equipmentId: equipmentId || undefined };

  const jobs = useQuery({
    queryKey: ['job-calendar', params], refetchOnMount: 'always',
    queryFn: () => api<{ data: JobRow[]; truncated: boolean }>(`/test-jobs/calendar?${qs(params)}`),
  });
  const engineers = useQuery({
    queryKey: ['job-engineers'],
    queryFn: async () => (await api<{ data: { id: number; fullName: string }[] }>('/test-jobs/engineers')).data,
  });
  const equipment = useQuery({
    queryKey: ['equipment-options'], enabled: can('equipment.view'),
    queryFn: () => fetchAll<Equipment>('/equipment', {}),
  });
  const on = (day: string) => (jobs.data?.data ?? []).filter((j) => j.plannedStart <= day && j.plannedEnd >= day);
  const locale = lang === 'mr' ? 'mr-IN' : 'en-IN';
  const title = new Date(`${first}T00:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const weekday = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' });
  const go = (next: string) => { setMonth(next); setSelected(`${next}-01`); };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('schedule')}</h1>
      <div className="card flex flex-wrap items-center gap-3 p-3">
        <button className="btn-secondary" onClick={() => go(shiftMonth(month, -1))}>{t('previous')}</button>
        <strong className="min-w-40 text-center">{title}</strong>
        <button className="btn-secondary" onClick={() => go(shiftMonth(month, 1))}>{t('next')}</button>
        <button className="btn-secondary" onClick={() => { setMonth(todayInput().slice(0, 7)); setSelected(todayInput()); }}>
          {t('today')}
        </button>
        <select className="input w-auto" aria-label={t('engineer')} value={engineerId} onChange={(e) => setEngineer(e.target.value)}>
          <option value="">{t('allEngineers')}</option>
          {engineers.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </select>
        <select className="input w-auto" aria-label={t('equipment')} value={equipmentId} onChange={(e) => setEquipment(e.target.value)}>
          <option value="">{t('allEquipment')}</option>
          {equipment.data?.map((e) => <option key={e.id} value={e.id}>{e.equipmentCode} · {e.name}</option>)}
        </select>
      </div>
      <ErrorBox message={jobs.error ? errorText(jobs.error) : ''} />
      {jobs.data?.truncated && <ErrorBox message={t('calendarTruncated')} />}
      <div className="card overflow-x-auto">
        <div className="grid min-w-[700px] grid-cols-7 text-xs">
          {days.slice(0, 7).map((d) => <div key={d} className="border-b bg-slate-50 p-2 font-semibold">{weekday(d)}</div>)}
          {days.map((day) => {
            const list = on(day);
            return (
              <button type="button" key={day} onClick={() => setSelected(day)} aria-pressed={selected === day}
                aria-label={`${showDate(day)} (${list.length})`}
                className={`flex min-h-24 flex-col items-stretch gap-1 border-b border-r p-1 text-left
                  ${day.startsWith(month) ? '' : 'bg-slate-50 text-slate-400'} ${selected === day ? 'ring-2 ring-inset ring-sky-600' : ''}`}>
                <span className={day === todayInput() ? 'self-start rounded-full bg-sky-700 px-1.5 text-white' : ''}>
                  {Number(day.slice(8))}
                </span>
                {list.slice(0, 3).map((j) => (
                  <span key={j.id} className={`truncate rounded px-1 ${j.overdue ? 'bg-red-100 text-red-800' : JOB_STATUS_STYLE[j.status]}`}>
                    {j.jobNumber.slice(-4)} {j.templateCode}
                  </span>
                ))}
                {list.length > 3 && <span>+{list.length - 3}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="card space-y-2 p-4">
        <h2 className="font-semibold">{showDate(selected)}</h2>
        {!on(selected).length && <p className="text-sm text-slate-500">{t('noRecords')}</p>}
        {on(selected).map((j) => (
          <div key={j.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-sm">
            <Link className="link-btn font-mono" to={`/test-jobs/${j.id}`}>{j.jobNumber}</Link>
            <JobStatusBadge status={j.status} />
            <span>{j.testName} · {j.sampleCode} · {j.engineerName}</span>
            <span className="text-slate-500">{showDate(j.plannedStart)} – {showDate(j.plannedEnd)}
              {j.equipment.length ? ` · ${j.equipment.map((e) => e.equipmentCode).join(', ')}` : ''}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
