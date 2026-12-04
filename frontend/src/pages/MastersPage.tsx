import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, fetchAll, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { Key } from '../i18n/translations';
import { Column, DataTable } from '../components/DataTable';
import { ErrorBox, Field, Modal, StatusBadge, useDebounced } from '../components/ui';

type Kind = 'customers' | 'products';
interface Row {
  id: number; code: string; name: string; status: string;
  contactPerson?: string | null; email?: string | null; phone?: string | null; category?: string | null;
}
type TextKey = 'code' | 'name' | 'contactPerson' | 'email' | 'phone' | 'category';
interface FieldDef { key: TextKey; label: Key; max: number; required?: boolean; type?: string }

const BASE: FieldDef[] = [
  { key: 'code', label: 'code', max: 20, required: true },
  { key: 'name', label: 'name', max: 160, required: true },
];
const FIELDS: Record<Kind, FieldDef[]> = {
  customers: [...BASE,
    { key: 'contactPerson', label: 'contactPerson', max: 120 },
    { key: 'email', label: 'email', max: 160, type: 'email' },
    { key: 'phone', label: 'phone', max: 30 }],
  products: [{ ...BASE[0], max: 40 }, BASE[1], { key: 'category', label: 'category', max: 80 }],
};

export function MastersPage() {
  const { t } = useAuth();
  const [kind, setKind] = useState<Kind>('products');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('masters')}</h1>
      <div className="flex gap-2">
        {(['products', 'customers'] as const).map((k) => (
          <button key={k} aria-pressed={kind === k} className={kind === k ? 'btn-primary' : 'btn-secondary'} onClick={() => setKind(k)}>{t(k)}</button>
        ))}
      </div>
      <MasterList key={kind} kind={kind} />
    </div>
  );
}

function MasterList({ kind }: { kind: Kind }) {
  const { t, can } = useAuth();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; dir: 'asc' | 'desc' }>({ by: 'name', dir: 'asc' });
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const term = useDebounced(search);
  const params = { search: term, sortBy: sort.by, sortDir: sort.dir };
  const list = useQuery({
    queryKey: [kind, params, page],
    queryFn: () => api<Page<Row>>(`/${kind}?${qs({ ...params, page, pageSize: 20 })}`),
  });
  const refresh = () => client.invalidateQueries({ queryKey: [kind] });
  const remove = useMutation({ mutationFn: (id: number) => api(`/${kind}/${id}`, 'DELETE'), onSuccess: refresh });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const rows = await fetchAll<Row>(`/${kind}`, params);
      downloadCsv(`${kind}.csv`, [
        [...FIELDS[kind].map((f) => t(f.label)), t('status')],
        ...rows.map((r) => [...FIELDS[kind].map((f) => r[f.key]), r.status]),
      ]);
    },
  });

  const columns: Column<Row>[] = [
    ...FIELDS[kind].map((f): Column<Row> => ({
      key: f.key, label: t(f.label),
      sortKey: f.key === 'code' || f.key === 'name' ? f.key : undefined,
      render: (r) => r[f.key] ?? '—',
    })),
    { key: 'status', label: t('status'), render: (r) => <StatusBadge status={r.status} /> },
  ];
  if (can('masters.manage')) {
    columns.push({
      key: 'actions', label: t('actions'),
      render: (r) => (
        <div className="flex gap-3">
          <button className="link-btn" onClick={() => setEditing(r)}>{t('edit')}</button>
          <button className="link-btn !text-red-700" onClick={() => window.confirm(`${t('delete')}: ${r.name}\n${t('confirmAction')}`) && remove.mutate(r.id)}>{t('delete')}</button>
        </div>
      ),
    });
  }
  const failure = remove.error ?? exportCsv.error ?? list.error;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-sm" type="search" maxLength={100} placeholder={t('search')} aria-label={t('search')} value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <button className="btn-secondary" onClick={() => exportCsv.mutate()}>{t('exportCsv')}</button>
        {kind === 'products' && can('masters.import') && (
          <Link to="/masters/import" className="btn-secondary">{t('importProducts')}</Link>
        )}
        {can('masters.manage') && (
          <button className="btn-primary" onClick={() => setEditing('new')}>{t(kind === 'customers' ? 'newCustomer' : 'newProduct')}</button>
        )}
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={20} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy={sort.by} sortDir={sort.dir}
        onSort={(by) => { setSort({ by, dir: sort.by === by && sort.dir === 'asc' ? 'desc' : 'asc' }); setPage(1); }} />
      {editing && (
        <MasterForm kind={kind} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); client.removeQueries({ queryKey: ['request-options'] }); client.removeQueries({ queryKey: ['product-options'] }); }} />
      )}
    </div>
  );
}

function MasterForm({ kind, row, onClose, onSaved }: { kind: Kind; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useAuth();
  const [form, setForm] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(FIELDS[kind].map((f) => [f.key, row?.[f.key] ?? ''])),
    status: row?.status ?? 'ACTIVE',
  }));
  const save = useMutation({
    mutationFn: () => api(row ? `/${kind}/${row.id}` : `/${kind}`, row ? 'PATCH' : 'POST', form),
    onSuccess: onSaved,
  });
  const title: Key = kind === 'customers' ? (row ? 'editCustomer' : 'newCustomer') : row ? 'editProduct' : 'newProduct';
  return (
    <Modal title={t(title)} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <ErrorBox message={save.error ? errorText(save.error) : ''} />
        {FIELDS[kind].map((f) => (
          <Field key={f.key} label={t(f.label)}>
            <input className="input" type={f.type ?? 'text'} required={f.required} maxLength={f.max} value={form[f.key]}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          </Field>
        ))}
        <Field label={t('status')}>
          <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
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
