import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { Column, DataTable } from '../components/DataTable';
import { ErrorBox, Field, Modal, StatusBadge, useDebounced } from '../components/ui';

interface Dept { id: number; code: string; name: string; requiresHeadApproval: boolean; status: 'ACTIVE' | 'INACTIVE' }

export function DepartmentsPage() {
  const { t, can } = useAuth();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'name', dir: 'asc' });
  const [editing, setEditing] = useState<Dept | 'new' | null>(null);
  const term = useDebounced(search);
  const params = { search: term, status, sortBy: sort.by, sortDir: sort.dir };
  const list = useQuery({
    queryKey: ['departments', params, page],
    queryFn: () => api<Page<Dept>>(`/departments?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['departments'] });
  const remove = useMutation({ mutationFn: (id: number) => api(`/departments/${id}`, 'DELETE'), onSuccess: refresh });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const rows: Dept[] = [];
      for (let p = 1; ; p++) {
        const r = await api<Page<Dept>>(`/departments?${qs({ ...params, page: p, pageSize: 100 })}`);
        rows.push(...r.data);
        if (!r.data.length || rows.length >= r.meta.total) break;
      }
      downloadCsv('departments.csv', [[t('code'), t('name'), t('status')], ...rows.map((d) => [d.code, d.name, d.status])]);
    },
  });

  const columns: Column<Dept>[] = [
    { key: 'code', label: t('code'), sortKey: 'code', render: (d) => <span className="font-mono">{d.code}</span> },
    { key: 'name', label: t('name'), sortKey: 'name', render: (d) => d.name },
    { key: 'approval', label: t('headApproval'), render: (d) => (d.requiresHeadApproval ? '✓' : '—') },
    { key: 'status', label: t('status'), render: (d) => <StatusBadge status={d.status} /> },
  ];
  if (can('departments.manage')) {
    columns.push({
      key: 'actions', label: t('actions'),
      render: (d) => (
        <div className="flex gap-3">
          <button className="link-btn" onClick={() => setEditing(d)}>{t('edit')}</button>
          <button className="link-btn !text-red-700" onClick={() => window.confirm(`${t('delete')}: ${d.name}\n${t('confirmAction')}`) && remove.mutate(d.id)}>{t('delete')}</button>
        </div>
      ),
    });
  }

  const failure = remove.error ?? exportCsv.error ?? list.error;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('departments')}</h1>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => exportCsv.mutate()}>{t('exportCsv')}</button>
          {can('departments.manage') && <button className="btn-primary" onClick={() => setEditing('new')}>{t('newDepartment')}</button>}
        </div>
      </div>
      <div className="card grid gap-3 p-3 sm:grid-cols-2">
        <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input" aria-label={t('status')} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('allStatuses')}</option>
          <option value="ACTIVE">{t('active')}</option>
          <option value="INACTIVE">{t('inactive')}</option>
        </select>
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(d) => d.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      {editing && <DeptForm dept={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
    </div>
  );
}

function DeptForm({ dept, onClose, onSaved }: { dept: Dept | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useAuth();
  const [form, setForm] = useState({
    code: dept?.code ?? '', name: dept?.name ?? '',
    requiresHeadApproval: dept?.requiresHeadApproval ?? false, status: dept?.status ?? 'ACTIVE',
  });
  const save = useMutation({
    mutationFn: () => api(dept ? `/departments/${dept.id}` : '/departments', dept ? 'PATCH' : 'POST', form),
    onSuccess: onSaved,
  });
  return (
    <Modal title={dept ? t('editDepartment') : t('newDepartment')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <ErrorBox message={save.error ? errorText(save.error) : ''} />
        <Field label={t('code')}><input className="input" required pattern="[A-Za-z0-9_\-]{2,20}" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Field label={t('name')}><input className="input" required minLength={2} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label={t('status')}>
          <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Dept['status'] })}>
            <option value="ACTIVE">{t('active')}</option>
            <option value="INACTIVE">{t('inactive')}</option>
          </select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.requiresHeadApproval} onChange={(e) => setForm({ ...form, requiresHeadApproval: e.target.checked })} />
          {t('headApproval')}
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button className="btn-primary" disabled={save.isPending}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}
