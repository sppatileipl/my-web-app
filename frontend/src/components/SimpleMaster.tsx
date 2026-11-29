/** List and form for the three simple test master tables. */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, fetchAll, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Key } from '../i18n/translations';
import { Column, DataTable } from './DataTable';
import { ErrorBox, Field, Modal, StatusBadge, useDebounced } from './ui';

export type MasterKind = 'test-methods' | 'test-standards' | 'test-types';
type Row = { id: number; code: string; name: string; status: string } & Record<string, string | number | null>;

interface FieldDef {
  key: string; label: Key; max?: number; required?: boolean;
  type?: 'textarea' | 'number';
  options?: string[];
  /** Choices loaded from another master list. */
  from?: { path: string; permission: string };
  /** Row field that holds the readable name of the chosen record. */
  show?: string;
}

const FIELDS: Record<MasterKind, FieldDef[]> = {
  'test-types': [
    { key: 'code', label: 'code', max: 20, required: true },
    { key: 'name', label: 'name', max: 160, required: true },
    { key: 'discipline', label: 'discipline', max: 80, required: true },
    { key: 'description', label: 'description', max: 1000, type: 'textarea' },
  ],
  'test-standards': [
    { key: 'code', label: 'standardNumber', max: 60, required: true },
    { key: 'body', label: 'standardBody', options: ['IS', 'IEC', 'ISO', 'ASTM', 'UL', 'CUSTOMER', 'OTHER'], required: true },
    { key: 'title', label: 'title', max: 250, required: true },
    { key: 'edition', label: 'edition', max: 40 },
    { key: 'customerId', label: 'customer', from: { path: '/customers', permission: 'masters.view' }, show: 'customerName' },
  ],
  'test-methods': [
    { key: 'code', label: 'code', max: 30, required: true },
    { key: 'name', label: 'name', max: 200, required: true },
    { key: 'testTypeId', label: 'testType', from: { path: '/test-types', permission: 'testmaster.view' }, show: 'testTypeName', required: true },
    { key: 'standardId', label: 'standard', from: { path: '/test-standards', permission: 'testmaster.view' }, show: 'standardCode' },
    { key: 'clauseNo', label: 'clauseNo', max: 40 },
    { key: 'sopReference', label: 'sopReference', max: 120 },
    { key: 'estimatedHours', label: 'estimatedHours', type: 'number' },
    { key: 'description', label: 'description', max: 4000, type: 'textarea' },
  ],
};

const NUMERIC_KEYS = ['customerId', 'testTypeId', 'standardId', 'estimatedHours'];
const LIST_HIDDEN = ['description', 'title'];

export function SimpleMaster({ kind }: { kind: MasterKind }) {
  const { t, can } = useAuth();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'code', dir: 'asc' });
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const term = useDebounced(search);
  const params = { search: term, sortBy: sort.by, sortDir: sort.dir };
  const list = useQuery({
    queryKey: [kind, params, page], refetchOnMount: 'always',
    queryFn: () => api<Page<Row>>(`/${kind}?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: [kind] });
    client.removeQueries({ queryKey: ['master-options'] });
  };
  const remove = useMutation({ mutationFn: (id: number) => api(`/${kind}/${id}`, 'DELETE'), onSuccess: refresh });

  const columns: Column<Row>[] = FIELDS[kind].filter((f) => !LIST_HIDDEN.includes(f.key)).map((f) => ({
    key: f.key, label: t(f.label),
    sortKey: f.key === 'code' || f.key === 'name' ? f.key : undefined,
    render: (r) => r[f.show ?? f.key] ?? '—',
  }));
  // A standard's title is its name.
  if (kind === 'test-standards') columns.splice(1, 0, { key: 'name', label: t('title'), sortKey: 'name', render: (r) => r.name });
  columns.push({ key: 'status', label: t('status'), render: (r) => <StatusBadge status={r.status} /> });
  if (can('testmaster.manage')) {
    columns.push({
      key: 'actions', label: t('actions'),
      render: (r) => (
        <div className="flex gap-3">
          <button className="link-btn" onClick={() => setEditing(r)}>{t('edit')}</button>
          <button className="link-btn !text-red-700"
            onClick={() => window.confirm(`${t('delete')}: ${r.code}\n${t('confirmAction')}`) && remove.mutate(r.id)}>{t('delete')}</button>
        </div>
      ),
    });
  }
  const failure = remove.error ?? list.error;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-sm" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        {can('testmaster.manage') && <button className="btn-primary" onClick={() => setEditing('new')}>{t('addNew')}</button>}
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      {editing && (
        <MasterForm kind={kind} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); }} />
      )}
    </div>
  );
}

function Choice({ field, value, row, onChange }: {
  field: FieldDef; value: string; row: Row | null; onChange: (v: string) => void;
}) {
  const { can } = useAuth();
  const allowed = can(field.from!.permission);
  const options = useQuery({
    queryKey: ['master-options', field.from!.path], enabled: allowed,
    queryFn: () => fetchAll<Row>(field.from!.path, { status: 'ACTIVE' }),
  });
  const list = (options.data ?? []).map((o) => ({ id: String(o.id), text: `${o.code} · ${o.name}` }));
  // Keep the saved choice visible even if it has since become inactive.
  const saved = row?.[field.key];
  if (saved != null && !list.some((o) => o.id === String(saved))) {
    list.push({ id: String(saved), text: String(row![field.show!] ?? saved) });
  }
  return (
    <>
      <select className="input" required={field.required} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {list.map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
      </select>
      <ErrorBox message={options.error ? errorText(options.error) : ''} />
    </>
  );
}

function MasterForm({ kind, row, onClose, onSaved }: { kind: MasterKind; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useAuth();
  const [form, setForm] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(FIELDS[kind].map((f) => [f.key, row?.[f.key] != null ? String(row[f.key]) : f.options?.[1] ?? ''])),
    status: row?.status ?? 'ACTIVE',
  }));
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, string | number | null> = { ...form };
      for (const key of NUMERIC_KEYS) if (key in body) body[key] = form[key] ? Number(form[key]) : null;
      if (kind === 'test-standards' && form.body !== 'CUSTOMER') body.customerId = null;
      return api(row ? `/${kind}/${row.id}` : `/${kind}`, row ? 'PUT' : 'POST', body);
    },
    onSuccess: onSaved,
  });
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <Modal title={row ? `${t('edit')}: ${row.code}` : t('addNew')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <ErrorBox message={save.error ? errorText(save.error) : ''} />
        {FIELDS[kind].filter((f) => f.key !== 'customerId' || form.body === 'CUSTOMER').map((f) => (
          <Field key={f.key} label={`${t(f.label)}${f.required ? ' *' : ''}`}>
            {f.from ? <Choice field={f} row={row} value={form[f.key]} onChange={(v) => set(f.key, v)} />
              : f.options ? (
                <select className="input" value={form[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                  {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea className="input" rows={3} maxLength={f.max} value={form[f.key]} onChange={(e) => set(f.key, e.target.value)} />
              ) : (
                <input className="input" type={f.type ?? 'text'} step={f.type === 'number' ? '0.01' : undefined}
                  min={f.type === 'number' ? '0.01' : undefined} required={f.required} maxLength={f.max} value={form[f.key]}
                  onChange={(e) => set(f.key, e.target.value)} />
              )}
          </Field>
        ))}
        <Field label={t('status')}>
          <select className="input" value={form.status} onChange={(e) => set('status', e.target.value)}>
            <option value="ACTIVE">{t('active')}</option>
            <option value="INACTIVE">{t('inactive')}</option>
          </select>
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button className="btn-primary" disabled={save.isPending}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}
