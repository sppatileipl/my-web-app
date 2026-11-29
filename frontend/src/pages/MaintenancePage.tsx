import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, fetchAll, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { showDate } from '../lib/requests';
import {
  Alerts, EQUIPMENT_QUERY_KEYS, MaintenanceRow, MNT_STATUS_LABEL, MNT_TYPE_LABEL, todayInput,
} from '../lib/equipment';
import { Column, DataTable } from '../components/DataTable';
import { MaintenanceBadge } from '../components/EquipmentBadges';
import { ScheduleDialog } from '../components/MaintenanceDialogs';
import { ErrorBox, useDebounced } from '../components/ui';

const EMPTY = { status: '', maintenanceType: '', from: '', to: '', overdueOnly: 'false' };

/** Maintenance management. Records are started and completed on the equipment page. */
export function MaintenancePage() {
  const { t, can } = useAuth();
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const term = useDebounced(search);
  const params = { search: term, ...filters, sortDir: dir };
  const set = (key: keyof typeof EMPTY, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };

  const alerts = useQuery({
    queryKey: ['equipment-alerts'], refetchOnMount: 'always',
    queryFn: () => api<{ data: Alerts }>('/equipment/alerts').then((r) => r.data),
  });
  const list = useQuery({
    queryKey: ['maintenance', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<MaintenanceRow>>(`/maintenance?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const rows = await fetchAll<MaintenanceRow>('/maintenance', params);
      downloadCsv('maintenance-records.csv', [
        [t('equipmentId'), t('name'), t('maintenanceType'), t('status'), t('scheduledDate'), t('startedOn'), t('completedOn'),
          t('workDescription'), t('actionTaken'), t('performedBy'), t('cost'), t('nextDueDate')],
        ...rows.map((m) => [m.equipment.equipmentCode, m.equipment.name, t(MNT_TYPE_LABEL[m.maintenanceType]),
          t(MNT_STATUS_LABEL[m.status]), m.scheduledDate, m.startedOn, m.completedOn, m.description, m.actionTaken,
          m.performedByName, m.cost, m.nextDueDate]),
      ]);
    },
  });

  const columns: Column<MaintenanceRow>[] = [
    { key: 'equipment', label: t('equipmentItem'), render: (m) => (
      <><Link to={`/equipment/${m.equipment.id}`} className="link-btn font-mono">{m.equipment.equipmentCode}</Link><div>{m.equipment.name}</div></>) },
    { key: 'type', label: t('maintenanceType'), render: (m) => t(MNT_TYPE_LABEL[m.maintenanceType]) },
    { key: 'work', label: t('workDescription'), render: (m) => <div className="max-w-xs break-words">{m.description}</div> },
    { key: 'date', label: t('scheduledDate'), sortKey: 'date', render: (m) => (
      <span className={m.status === 'SCHEDULED' && m.scheduledDate < todayInput() ? 'font-semibold text-red-700' : ''}>
        {showDate(m.scheduledDate)}
      </span>) },
    { key: 'completed', label: t('completedOn'), render: (m) => (m.completedOn ? showDate(m.completedOn) : '—') },
    { key: 'status', label: t('status'), render: (m) => <MaintenanceBadge status={m.status} /> },
  ];

  const counts = alerts.data?.maintenanceCounts;
  const failure = alerts.error ?? list.error ?? exportCsv.error;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('maintenance')}</h1>
        {can('equipment.maintain') && <button className="btn-primary" onClick={() => setAdding(true)}>{t('scheduleMaintenance')}</button>}
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('maintenanceDueList')}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {([['overdue', counts?.overdue], ['calDueSoon', counts?.dueSoon], ['equipmentUnderMaintenance', counts?.underMaintenance]] as const)
            .map(([label, value]) => (
              <div key={label} className="card p-4">
                <div className="text-2xl font-semibold">{value ?? '–'}</div>
                <div className="text-sm text-slate-600">{t(label)}</div>
              </div>
            ))}
        </div>
        <div className="card divide-y divide-slate-100">
          {!alerts.data?.maintenance.length && <p className="p-4 text-sm text-slate-500">{alerts.isLoading ? t('loading') : t('noRecords')}</p>}
          {[...(alerts.data?.maintenance ?? [])]
            .sort((a, b) => a.maintenanceDueDate!.localeCompare(b.maintenanceDueDate!))
            .map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  <Link to={`/equipment/${a.id}`} className="link-btn mr-2 font-mono">{a.equipmentCode}</Link>
                  {a.name} <span className="text-slate-500">· {a.location}</span>
                </span>
                <span className={a.maintenanceOverdue ? 'font-semibold text-red-700' : 'text-slate-600'}>
                  {showDate(a.maintenanceDueDate!)}{a.maintenanceOverdue ? ` · ${t('overdue')}` : ''}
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
        <div className="card grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
          <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <select className="input" aria-label={t('status')} value={filters.status} onChange={(e) => set('status', e.target.value)}>
            <option value="">{t('allStatuses')}</option>
            {Object.entries(MNT_STATUS_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
          </select>
          <select className="input" aria-label={t('maintenanceType')} value={filters.maintenanceType} onChange={(e) => set('maintenanceType', e.target.value)}>
            <option value="">{t('allTypes')}</option>
            {Object.entries(MNT_TYPE_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><span className="whitespace-nowrap">{t('fromDate')}</span>
            <input className="input" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm"><span className="whitespace-nowrap">{t('toDate')}</span>
            <input className="input" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={filters.overdueOnly === 'true'} onChange={(e) => set('overdueOnly', String(e.target.checked))} />
            {t('overdueOnly')}
          </label>
        </div>
        <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(m) => m.id} loading={list.isLoading}
          page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
          sortBy="date" sortDir={dir} onSort={() => { setDir(dir === 'asc' ? 'desc' : 'asc'); setPage(1); }} />
      </section>

      {adding && (() => {
        const done = () => { setAdding(false); for (const key of EQUIPMENT_QUERY_KEYS) client.invalidateQueries({ queryKey: [key] }); };
        return <ScheduleDialog onClose={done} onDone={done} />;
      })()}
    </div>
  );
}
