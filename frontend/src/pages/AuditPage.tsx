/** Read-only audit trail: filters, old and new values, and export. */
import { FormEvent, useCallback, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api, downloadFile, errorText, Page, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDateTime } from '../lib/requests';
import { DataTable } from '../components/DataTable';
import { ErrorBox, Field, Modal } from '../components/ui';

interface Entry {
  id: number; userName: string | null; userEmail: string | null; action: string; entityType: string;
  entityId: number | null; oldValue: unknown; newValue: unknown; ipAddress: string | null;
  userAgent: string | null; createdAt: string;
}
interface Options { actions: string[]; entityTypes: string[]; users: { id: number; name: string }[] }

const EMPTY = { userId: '', action: '', entityType: '', entityId: '', from: '', to: '' };

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (v === undefined ? '–' : typeof v === 'string' ? v : JSON.stringify(v));

/** One line per field, so that the old and new value stand side by side. */
function changes(entry: Entry) {
  const before = isRecord(entry.oldValue) ? entry.oldValue : entry.oldValue == null ? {} : { value: entry.oldValue };
  const after = isRecord(entry.newValue) ? entry.newValue : entry.newValue == null ? {} : { value: entry.newValue };
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .map((field) => ({ field, old: text(before[field]), new: text(after[field]) }));
}

export function AuditPage() {
  const { t, user } = useAuth();
  const [draft, setDraft] = useState(EMPTY);
  const [filter, setFilter] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [open, setOpen] = useState<Entry | null>(null);
  const close = useCallback(() => setOpen(null), []);

  const options = useQuery({
    queryKey: ['audit-options', user!.id],
    queryFn: async () => (await api<{ data: Options }>('/audit-logs/options')).data,
  });
  const list = useQuery({
    queryKey: ['audit', user!.id, filter, page, sortDir], placeholderData: keepPreviousData, refetchOnMount: 'always',
    queryFn: () => api<Page<Entry>>(`/audit-logs?${qs({ ...filter, page, pageSize: 25, sortDir })}`),
  });
  const download = useMutation({
    mutationFn: (format: string) => downloadFile(`/audit-logs/export?${qs({ ...filter, format })}`, `testlab-audit.${format}`),
  });

  const apply = (e: FormEvent) => { e.preventDefault(); download.reset(); setFilter(draft); setPage(1); };
  const clear = () => { download.reset(); setDraft(EMPTY); setFilter(EMPTY); setPage(1); };
  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value });
  const failure = list.error ?? options.error ?? download.error;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t('auditTrail')}</h1>
        <p className="text-sm text-slate-500">{t('auditHint')}</p>
      </div>
      <form onSubmit={apply} className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('auditUser')}>
          <select className="input" value={draft.userId} onChange={set('userId')}>
            <option value="">{t('allOption')}</option>
            {options.data?.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label={t('auditAction')}>
          <select className="input" value={draft.action} onChange={set('action')}>
            <option value="">{t('allOption')}</option>
            {options.data?.actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </Field>
        <Field label={t('recordType')}>
          <select className="input" value={draft.entityType} onChange={set('entityType')}>
            <option value="">{t('allOption')}</option>
            {options.data?.entityTypes.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </Field>
        <Field label={t('recordId')}>
          <input type="number" min={1} step={1} className="input" value={draft.entityId} onChange={set('entityId')} />
        </Field>
        <Field label={t('fromDate')}><input type="date" className="input" value={draft.from} onChange={set('from')} /></Field>
        <Field label={t('toDate')}><input type="date" className="input" value={draft.to} onChange={set('to')} /></Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <button type="submit" className="btn-primary">{t('apply')}</button>
          <button type="button" className="btn-secondary" onClick={clear}>{t('clearFilters')}</button>
          <button type="button" className="btn-secondary" disabled={download.isPending} onClick={() => download.mutate('xlsx')}>Excel</button>
          <button type="button" className="btn-secondary" disabled={download.isPending} onClick={() => download.mutate('csv')}>CSV</button>
        </div>
      </form>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <DataTable<Entry>
        columns={[
          { key: 'when', label: t('dateTime'), sortKey: 'when', render: (r) => showDateTime(r.createdAt) },
          { key: 'user', label: t('auditUser'), render: (r) => r.userName ?? '–' },
          { key: 'action', label: t('auditAction'), render: (r) => r.action },
          { key: 'type', label: t('recordType'), render: (r) => `${r.entityType}${r.entityId ? ` #${r.entityId}` : ''}` },
          { key: 'ip', label: t('ipAddress'), render: (r) => r.ipAddress ?? '–' },
          { key: 'view', label: '', render: (r) => <button type="button" className="link-btn" onClick={() => setOpen(r)}>{t('viewDetails')}</button> },
        ]}
        rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.isLoading}
        page={page} pageSize={25} total={list.data?.meta.total ?? 0} onPage={setPage}
        sortBy="when" sortDir={sortDir} onSort={() => { setSortDir(sortDir === 'asc' ? 'desc' : 'asc'); setPage(1); }} />

      {open && (
        <Modal title={`${open.action} · ${open.entityType}${open.entityId ? ` #${open.entityId}` : ''}`} onClose={close}>
          <dl className="space-y-1 text-sm">
            <div><dt className="inline font-medium">{t('dateTime')}: </dt><dd className="inline">{showDateTime(open.createdAt)}</dd></div>
            <div><dt className="inline font-medium">{t('auditUser')}: </dt><dd className="inline break-all">{open.userName ?? '–'} {open.userEmail}</dd></div>
            <div><dt className="inline font-medium">{t('ipAddress')}: </dt><dd className="inline">{open.ipAddress ?? '–'}</dd></div>
            <div><dt className="inline font-medium">{t('browserUsed')}: </dt><dd className="inline break-all">{open.userAgent ?? '–'}</dd></div>
          </dl>
          <div className="mt-3 max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead><tr><th className="th !px-2">{t('fieldName')}</th><th className="th !px-2">{t('oldValue')}</th><th className="th !px-2">{t('newValue')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {changes(open).map((c) => (
                  <tr key={c.field}>
                    <td className="break-all px-2 py-1 font-medium">{c.field}</td>
                    <td className="whitespace-pre-wrap break-all px-2 py-1">{c.old}</td>
                    <td className="whitespace-pre-wrap break-all px-2 py-1">{c.new}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!changes(open).length && <p className="py-3 text-sm text-slate-500">{t('noValues')}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
