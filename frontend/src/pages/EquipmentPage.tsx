import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, fetchAll, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { showDate } from '../lib/requests';
import { CAL_STATE_LABEL, Equipment, EQUIPMENT_QUERY_KEYS, EQUIPMENT_STATUS_LABEL } from '../lib/equipment';
import { Column, DataTable } from '../components/DataTable';
import { CalibrationBadge, EquipmentStatusBadge } from '../components/EquipmentBadges';
import { EquipmentForm } from '../components/EquipmentForm';
import { ErrorBox, useDebounced } from '../components/ui';

export function EquipmentPage() {
  const { t, can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [calibrationState, setCalibrationState] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'equipmentCode', dir: 'asc' });
  const term = useDebounced(search);
  const params = { search: term, status, calibrationState, sortBy: sort.by, sortDir: sort.dir };

  const list = useQuery({
    queryKey: ['equipment', params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<Equipment>>(`/equipment?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const rows = await fetchAll<Equipment>('/equipment', params);
      downloadCsv('equipment.csv', [
        [t('equipmentId'), t('name'), t('category'), t('make'), t('modelName'), t('serialNumber'), t('location'), t('status'),
          t('calibrationState'), t('lastCalibration'), t('nextDueDate'), t('maintenanceDue')],
        ...rows.map((e) => [e.equipmentCode, e.name, e.category, e.make, e.model, e.serialNumber, e.location,
          t(EQUIPMENT_STATUS_LABEL[e.status]), t(CAL_STATE_LABEL[e.calibrationState]),
          e.lastCalibrationDate, e.calibrationDueDate, e.maintenanceDueDate]),
      ]);
    },
  });

  // A USB scanner that types like a keyboard also works here.
  const openCode = (e: FormEvent) => {
    e.preventDefault();
    const value = code.trim().split('/equipment/code/').pop()!.trim();
    if (value) navigate(`/equipment/code/${encodeURIComponent(value.toUpperCase())}`);
  };

  const columns: Column<Equipment>[] = [
    { key: 'code', label: t('equipmentId'), sortKey: 'equipmentCode', render: (e) => (
      <Link to={`/equipment/${e.id}`} className="link-btn whitespace-nowrap font-mono">{e.equipmentCode}</Link>) },
    { key: 'name', label: t('name'), sortKey: 'name', render: (e) => (
      <><div>{e.name}</div><div className="text-xs text-slate-500">{e.make} · {e.model} · {e.serialNumber}</div></>) },
    { key: 'location', label: t('location'), sortKey: 'location', render: (e) => e.location },
    { key: 'status', label: t('status'), sortKey: 'status', render: (e) => <EquipmentStatusBadge status={e.status} /> },
    { key: 'calibration', label: t('calibration'), sortKey: 'calibrationDueDate', render: (e) => (
      <><CalibrationBadge state={e.calibrationState} />
        {e.calibrationDueDate && <div className="mt-1 whitespace-nowrap text-xs text-slate-500">{showDate(e.calibrationDueDate)}</div>}</>) },
    { key: 'maintenance', label: t('maintenanceDue'), sortKey: 'maintenanceDueDate', render: (e) => (
      e.maintenanceDueDate
        ? <span className={`whitespace-nowrap ${e.maintenanceOverdue ? 'font-semibold text-red-700' : ''}`}>
            {showDate(e.maintenanceDueDate)}{e.maintenanceOverdue ? ` · ${t('overdue')}` : ''}
          </span>
        : '—') },
  ];

  const failure = list.error ?? exportCsv.error;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('equipment')}</h1>
        <div className="flex gap-2">
          <button className="btn-secondary" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>{t('exportCsv')}</button>
          {can('equipment.import') && <Link to="/equipment/import" className="btn-secondary">{t('importCsv')}</Link>}
          {can('equipment.manage') && <button className="btn-primary" onClick={() => setCreating(true)}>{t('newEquipment')}</button>}
        </div>
      </div>
      <form className="card flex flex-wrap gap-2 p-3" onSubmit={openCode}>
        <input className="input max-w-md font-mono" maxLength={200} placeholder={t('findEquipmentByCode')} aria-label={t('findEquipmentByCode')}
          value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn-secondary">{t('open')}</button>
      </form>
      <div className="card grid gap-3 p-3 sm:grid-cols-3">
        <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input" aria-label={t('status')} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('allStatuses')}</option>
          {Object.entries(EQUIPMENT_STATUS_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
        <select className="input" aria-label={t('calibrationState')} value={calibrationState}
          onChange={(e) => { setCalibrationState(e.target.value); setPage(1); }}>
          <option value="">{t('allCalibrationStates')}</option>
          {Object.entries(CAL_STATE_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(e) => e.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      {creating && (
        <EquipmentForm onClose={() => setCreating(false)}
          onSaved={(id) => {
            for (const key of EQUIPMENT_QUERY_KEYS) client.invalidateQueries({ queryKey: [key] });
            navigate(`/equipment/${id}`);
          }} />
      )}
    </div>
  );
}
