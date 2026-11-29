import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { Column, DataTable } from '../components/DataTable';
import { ErrorBox, Field, Modal, Notice, StatusBadge, useDebounced } from '../components/ui';

interface UserRow {
  id: number; employeeCode: string | null; fullName: string; email: string; status: 'ACTIVE' | 'INACTIVE';
  lastLoginAt: string | null; role: { id: number; code: string; name: string }; department: { id: number; name: string } | null;
}
interface Option { id: number; name: string; code: string }

/** Loads every page of a list endpoint (100 rows per request). */
async function fetchAll<T>(path: string, params: Record<string, string | number | undefined>) {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const r = await api<Page<T>>(`${path}?${qs({ ...params, page, pageSize: 100 })}`);
    out.push(...r.data);
    if (!r.data.length || out.length >= r.meta.total) return out;
  }
}

export function UsersPage() {
  const { t, can, user: me } = useAuth();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ roleId: '', departmentId: '', status: '' });
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'fullName', dir: 'asc' });
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const term = useDebounced(search);
  const params = { search: term, ...filters, sortBy: sort.by, sortDir: sort.dir };

  const list = useQuery({
    queryKey: ['users', params, page],
    queryFn: () => api<Page<UserRow>>(`/users?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<{ data: Option[] }>('/roles').then((r) => r.data) });
  const departments = useQuery({
    queryKey: ['departments', 'all'], enabled: can('departments.view'),
    queryFn: () => fetchAll<Option & { status: string }>('/departments', {}),
  });

  const done = () => { setMessage(t('saved')); setError(''); client.invalidateQueries({ queryKey: ['users'] }); };
  const act = useMutation({
    mutationFn: (a: { path: string; method: string; body?: unknown }) => api(a.path, a.method, a.body),
    onSuccess: done,
    onError: (e) => { setMessage(''); setError(errorText(e)); },
  });
  const confirmAct = (label: string, u: UserRow, a: { path: string; method: string; body?: unknown }) => {
    if (window.confirm(`${label}: ${u.fullName}\n${t('confirmAction')}`)) act.mutate(a);
  };

  const exportAll = async () => {
    try {
      const rows = await fetchAll<UserRow>('/users', params);
      downloadCsv('users.csv', [
        [t('employeeCode'), t('fullName'), t('email'), t('role'), t('department'), t('status')],
        ...rows.map((u) => [u.employeeCode, u.fullName, u.email, u.role.name, u.department?.name, u.status]),
      ]);
    } catch (e) { setError(errorText(e)); }
  };

  const columns: Column<UserRow>[] = [
    { key: 'name', label: t('fullName'), sortKey: 'fullName', render: (u) => <><div className="font-medium">{u.fullName}</div><div className="text-xs text-slate-500">{u.employeeCode}</div></> },
    { key: 'email', label: t('email'), sortKey: 'email', render: (u) => u.email },
    { key: 'role', label: t('role'), render: (u) => u.role.name },
    { key: 'dept', label: t('department'), render: (u) => u.department?.name ?? '—' },
    { key: 'status', label: t('status'), render: (u) => <StatusBadge status={u.status} /> },
    { key: 'login', label: t('lastLogin'), sortKey: 'lastLoginAt', render: (u) => (u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-IN') : '—') },
  ];
  if (can('users.manage')) {
    columns.push({
      key: 'actions', label: t('actions'),
      render: (u) => (
        <div className="flex flex-wrap gap-3">
          <button className="link-btn" onClick={() => setEditing(u)}>{t('edit')}</button>
          {u.id !== me!.id && <>
            <button className="link-btn" onClick={() => {
              const label = u.status === 'ACTIVE' ? t('deactivate') : t('activate');
              confirmAct(label, u, { path: `/users/${u.id}/status`, method: 'PATCH', body: { status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } });
            }}>{u.status === 'ACTIVE' ? t('deactivate') : t('activate')}</button>
            <button className="link-btn" onClick={() => setResetting(u)}>{t('resetPassword')}</button>
            <button className="link-btn !text-red-700" onClick={() => confirmAct(t('delete'), u, { path: `/users/${u.id}`, method: 'DELETE' })}>{t('delete')}</button>
          </>}
        </div>
      ),
    });
  }

  const setFilter = (k: keyof typeof filters, v: string) => { setFilters({ ...filters, [k]: v }); setPage(1); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('users')}</h1>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={exportAll}>{t('exportCsv')}</button>
          {can('users.manage') && <button className="btn-primary" onClick={() => setEditing('new')}>{t('newUser')}</button>}
        </div>
      </div>
      <div className="card grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <input className="input" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input" aria-label={t('role')} value={filters.roleId} onChange={(e) => setFilter('roleId', e.target.value)}>
          <option value="">{t('allRoles')}</option>
          {roles.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        {can('users.view_all') && can('departments.view') && (
          <select className="input" aria-label={t('department')} value={filters.departmentId} onChange={(e) => setFilter('departmentId', e.target.value)}>
            <option value="">{t('allDepartments')}</option>
            {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <select className="input" aria-label={t('status')} value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">{t('allStatuses')}</option>
          <option value="ACTIVE">{t('active')}</option>
          <option value="INACTIVE">{t('inactive')}</option>
        </select>
      </div>
      <Notice message={message} />
      <ErrorBox message={error || (list.error ? errorText(list.error) : '')} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(u) => u.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      {editing && (
        <UserForm user={editing === 'new' ? null : editing} roles={roles.data ?? []}
          departments={departments.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); done(); }} />
      )}
      {resetting && <ResetForm user={resetting} onClose={() => setResetting(null)} onSaved={() => { setResetting(null); done(); }} />}
    </div>
  );
}

function UserForm({ user, roles, departments, onClose, onSaved }: {
  user: UserRow | null; roles: Option[]; departments: (Option & { status: string })[]; onClose: () => void; onSaved: () => void;
}) {
  const { t } = useAuth();
  const [form, setForm] = useState({
    fullName: user?.fullName ?? '', email: user?.email ?? '', employeeCode: user?.employeeCode ?? '',
    roleId: String(user?.role.id ?? ''), departmentId: String(user?.department?.id ?? ''), password: '',
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const deptRequired = ['DEPT_REQUESTER', 'DEPT_HEAD'].includes(roles.find((r) => String(r.id) === form.roleId)?.code ?? '');
  const save = useMutation({
    mutationFn: () => {
      const body = {
        fullName: form.fullName, email: form.email, employeeCode: form.employeeCode.trim() || null,
        roleId: Number(form.roleId), departmentId: form.departmentId ? Number(form.departmentId) : null,
      };
      return user ? api(`/users/${user.id}`, 'PATCH', body) : api('/users', 'POST', { ...body, password: form.password });
    },
    onSuccess: onSaved,
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <Modal title={user ? t('editUser') : t('newUser')} onClose={onClose}>
      <form className="space-y-3" onSubmit={submit}>
        <ErrorBox message={save.error ? errorText(save.error) : ''} />
        <Field label={t('fullName')}><input className="input" required minLength={2} maxLength={120} value={form.fullName} onChange={set('fullName')} /></Field>
        <Field label={t('email')}><input className="input" type="email" required maxLength={160} value={form.email} onChange={set('email')} /></Field>
        <Field label={t('employeeCode')}><input className="input" maxLength={30} value={form.employeeCode} onChange={set('employeeCode')} /></Field>
        <Field label={t('role')}>
          <select className="input" required value={form.roleId} onChange={set('roleId')}>
            <option value="">{t('select')}</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
        <Field label={t('department')}>
          <select className="input" required={deptRequired} value={form.departmentId} onChange={set('departmentId')}>
            <option value="">{t('none')}</option>
            {departments.filter((d) => d.status === 'ACTIVE' || d.id === user?.department?.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        {!user && <Field label={t('tempPassword')} hint={t('passwordRules')}><input className="input" type="password" autoComplete="new-password" required value={form.password} onChange={set('password')} /></Field>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button className="btn-primary" disabled={save.isPending}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}

function ResetForm({ user, onClose, onSaved }: { user: UserRow; onClose: () => void; onSaved: () => void }) {
  const { t } = useAuth();
  const [password, setPassword] = useState('');
  const save = useMutation({ mutationFn: () => api(`/users/${user.id}/reset-password`, 'POST', { password }), onSuccess: onSaved });
  return (
    <Modal title={`${t('resetPassword')}: ${user.fullName}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <ErrorBox message={save.error ? errorText(save.error) : ''} />
        <Field label={t('tempPassword')} hint={t('passwordRules')}><input className="input" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button className="btn-primary" disabled={save.isPending}>{t('confirm')}</button>
        </div>
      </form>
    </Modal>
  );
}
