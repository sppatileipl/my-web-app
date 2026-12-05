import { useState } from 'react';
import { useFileViewer } from '../components/FileViewer';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, fetchAll, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { showDate } from '../lib/requests';
import {
  Alerts, CalibrationRow, CAL_STATE_LABEL, CAL_TYPE_LABEL, EQUIPMENT_QUERY_KEYS, RESULT_LABEL,
} from '../lib/equipment';
import { Column, DataTable } from '../components/DataTable';
import { CalibrationBadge } from '../components/EquipmentBadges';
import { CalibrationDialog } from '../components/CalibrationDialogs';
import { ErrorBox, useDebounced } from '../components/ui';

const ATTENTION = ['OVERDUE', 'FAILED', 'RECALIBRATION_REQUIRED', 'NOT_CALIBRATED', 'DUE_SOON'];

/** Calibration management: what is due, and the register of all records. */
export function CalibrationPage() {
  const viewer = useFileViewer();
  const { t, can } = useAuth();
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [state, setState] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ result: '', from: '', to: '', includeVoided: 'false' });
  const [page, setPage] = useState(1);
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const term = useDebounced(search);
  const params = { search: term, ...filters, sortDir: dir };
  const set = (key: keyof typeof filters, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };

  const alerts = useQuery({
    queryKey: ['equipment-alerts'], refetchOnMount: 'always',
    queryFn: () => api<{ data: Alerts }>('/equipment/alerts').then((r) => r.data),
  });
  const list = useQuery({
    queryKey: ['calibrations', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<CalibrationRow>>(`/calibrations?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const rows = await fetchAll<CalibrationRow>('/calibrations', params);
      downloadCsv('calibration-records.csv', [
        [t('equipmentId'), t('name'), t('calibrationDate'), t('result'), t('nextDueDate'), t('certificateNumber'),
          t('agency'), t('calibrationType'), t('referenceStandard'), t('recordedBy'), t('voided'), t('remarks')],
        ...rows.map((c) => [c.equipment.equipmentCode, c.equipment.name, c.calibrationDate, t(RESULT_LABEL[c.result]),
          c.nextDueDate, c.certificateNumber, c.agency, t(CAL_TYPE_LABEL[c.calibrationType]), c.referenceStandard,
          c.recordedBy, c.voided?.reason, c.remarks]),
      ]);
    },
  });
  const download = useMutation({
    mutationFn: (c: CalibrationRow) =>
      viewer.open(`/equipment/${c.equipment.id}/calibrations/${c.id}/certificate`, c.certificate!.name),
  });

  const due = (alerts.data?.calibration ?? [])
    .filter((a) => !state || a.calibrationState === state)
    .sort((a, b) => ATTENTION.indexOf(a.calibrationState) - ATTENTION.indexOf(b.calibrationState)
      || (a.calibrationDueDate ?? '').localeCompare(b.calibrationDueDate ?? ''));

  const columns: Column<CalibrationRow>[] = [
    { key: 'equipment', label: t('equipmentItem'), render: (c) => (
      <><Link to={`/equipment/${c.equipment.id}`} className="link-btn font-mono">{c.equipment.equipmentCode}</Link><div>{c.equipment.name}</div></>) },
    { key: 'date', label: t('calibrationDate'), sortKey: 'date', render: (c) => showDate(c.calibrationDate) },
    { key: 'result', label: t('result'), render: (c) => (
      <>{t(RESULT_LABEL[c.result])}{c.voided && <div className="text-xs text-slate-500">{t('voided')}</div>}</>) },
    { key: 'due', label: t('nextDueDate'), render: (c) => (c.nextDueDate ? showDate(c.nextDueDate) : '—') },
    { key: 'certificate', label: t('certificate'), render: (c) => (
      <><div>{c.certificateNumber}</div>
        {c.certificate && <button className="link-btn" onClick={() => download.mutate(c)}>{t('open')}</button>}</>) },
    { key: 'agency', label: t('agency'), render: (c) => c.agency },
  ];

  const failure = alerts.error ?? list.error ?? exportCsv.error ?? download.error;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">{t('calibration')}</h1>
        {can('equipment.calibrate') && <button className="btn-primary" onClick={() => setAdding(true)}>{t('addCalibration')}</button>}
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('dueList')}</h2>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {ATTENTION.map((s) => (
            <button key={s} type="button" aria-pressed={state === s} onClick={() => setState(state === s ? '' : s)}
              className={`card p-4 text-left ${state === s ? 'ring-2 ring-sky-600' : ''}`}>
              <div className="text-2xl font-semibold">{alerts.data?.counts[s] ?? '–'}</div>
              <div className="text-sm text-slate-600">{t(CAL_STATE_LABEL[s])}</div>
            </button>
          ))}
        </div>
        <div className="card divide-y divide-slate-100">
          {!due.length && <p className="p-4 text-sm text-slate-500">{alerts.isLoading ? t('loading') : t('noRecords')}</p>}
          {due.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span>
                <Link to={`/equipment/${a.id}`} className="link-btn mr-2 font-mono">{a.equipmentCode}</Link>
                {a.name} <span className="text-slate-500">· {a.location}</span>
              </span>
              <span className="flex items-center gap-2">
                {a.calibrationDueDate && <span className="text-slate-600">{showDate(a.calibrationDueDate)}</span>}
                <CalibrationBadge state={a.calibrationState} />
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t('register')}</h2>
          <button className="btn-secondary" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>{t('exportCsv')}</button>
        </div>
        <div className="card grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <select className="input" aria-label={t('result')} value={filters.result} onChange={(e) => set('result', e.target.value)}>
            <option value="">{t('allResults')}</option>
            {Object.entries(RESULT_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><span className="whitespace-nowrap">{t('fromDate')}</span>
            <input className="input" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm"><span className="whitespace-nowrap">{t('toDate')}</span>
            <input className="input" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={filters.includeVoided === 'true'} onChange={(e) => set('includeVoided', String(e.target.checked))} />
            {t('includeVoided')}
          </label>
        </div>
        <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(c) => c.id} loading={list.isLoading}
          page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
          sortBy="date" sortDir={dir} onSort={() => { setDir(dir === 'asc' ? 'desc' : 'asc'); setPage(1); }} />
      </section>

      {adding && (() => {
        const done = () => { setAdding(false); for (const key of EQUIPMENT_QUERY_KEYS) client.invalidateQueries({ queryKey: [key] }); };
        return <CalibrationDialog onClose={done} onDone={done} />;
      })()}
    </div>
  );
}
