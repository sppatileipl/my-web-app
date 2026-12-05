import { useRef, useState } from 'react';
import { useFileViewer } from '../components/FileViewer';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Key } from '../i18n/translations';
import {
  ACCEPTED_FILES, Action, filesForm, RequestDetail, showDate, showDateTime, showSize, STATUS_LABEL,
} from '../lib/requests';
import { PriorityText, RequestStatusBadge } from '../components/RequestBadges';
import { RequestSamples } from '../components/RequestSamples';
import { ErrorBox, Field, Modal } from '../components/ui';

const ACTION_LABEL: Record<Action, Key> = {
  submit: 'submit', approve: 'approve', reject: 'reject', send_back: 'sendBack', cancel: 'cancelRequest',
};
const NEEDS_REASON: Action[] = ['reject', 'send_back', 'cancel'];

export function RequestDetailPage() {
  const viewer = useFileViewer();
  const { t } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [pending, setPending] = useState<{ action: Action; version: number } | null>(null);
  const [comment, setComment] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const query = useQuery({
    queryKey: ['request', id], staleTime: 0, refetchOnMount: 'always',
    queryFn: () => api<{ data: RequestDetail }>(`/test-requests/${id}`).then((r) => r.data),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ['request', id] });
    client.invalidateQueries({ queryKey: ['requests'] });
  };

  /** One mutation for the smaller actions, so there is a single error and busy state. */
  const task = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api(`/test-requests/${id}`, 'DELETE'),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['requests'] });
      navigate('/requests', { replace: true });
    },
  });

  if (!query.data) return query.error ? <ErrorBox message={errorText(query.error)} /> : <p>{t('loading')}</p>;
  const r = query.data;
  const uploadError = (location.state as { uploadError?: string } | null)?.uploadError;
  const failure = task.error ?? remove.error ?? query.error;

  const facts: [Key, string | number][] = [
    ['department', r.department.name], ['requester', r.requester.name],
    ['customer', r.customer?.name ?? '—'], ['product', `${r.product.code} · ${r.product.name}`],
    ['sampleDescription', r.sampleDescription], ['sampleQuantity', r.sampleQuantity],
    ['requiredDate', showDate(r.requiredDate)], ['createdOn', showDateTime(r.createdAt)],
  ];

  return (
    <div className="space-y-4">
      <Link to="/requests" className="link-btn">← {t('back')}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title font-mono">{r.requestNumber}</h1>
          <p className="text-slate-600">{r.projectName}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <RequestStatusBadge status={r.status} />
            <PriorityText priority={r.priority} />
            {r.overdue && <span className="font-semibold text-red-700">{t('overdue')}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.allowed.edit && <Link to={`/requests/${r.id}/edit`} className="btn-secondary">{t('edit')}</Link>}
          {r.allowed.delete && (
            <button className="btn-secondary" disabled={remove.isPending}
              onClick={() => window.confirm(`${t('delete')}: ${r.requestNumber}\n${t('confirmAction')}`) && remove.mutate()}>
              {t('delete')}
            </button>
          )}
          {r.allowed.actions.map((a) => (
            <button key={a} className={a === 'reject' || a === 'cancel' ? 'btn-danger' : a === 'send_back' ? 'btn-secondary' : 'btn-primary'}
              onClick={() => setPending({ action: a, version: r.version })}>
              {t(ACTION_LABEL[a])}
            </button>
          ))}
        </div>
      </div>

      <ErrorBox message={uploadError} />
      <ErrorBox message={failure ? errorText(failure) : ''} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card p-6">
            <h2 className="mb-3 font-semibold">{t('details')}</h2>
            <dl className="grid gap-3 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label}><dt className="text-xs font-semibold uppercase text-slate-500">{t(label)}</dt><dd className="break-words text-sm">{value}</dd></div>
              ))}
            </dl>
            <h3 className="mt-4 text-xs font-semibold uppercase text-slate-500">{t('testsRequired')}</h3>
            <p className="whitespace-pre-wrap break-words text-sm">{r.testsRequired}</p>
            {r.remarks && <>
              <h3 className="mt-4 text-xs font-semibold uppercase text-slate-500">{t('remarks')}</h3>
              <p className="whitespace-pre-wrap break-words text-sm">{r.remarks}</p>
            </>}
          </section>

          <RequestSamples requestId={r.id} requestStatus={r.status} />

          <section className="card space-y-3 p-6">
            <h2 className="font-semibold">{t('attachments')}</h2>
            {!r.attachments.length && <p className="text-sm text-slate-500">{t('noRecords')}</p>}
            <ul className="divide-y divide-slate-100">
              {r.attachments.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 break-all">{a.name} <span className="text-slate-500">({showSize(a.sizeBytes)} · {a.uploadedBy})</span></span>
                  <span className="flex gap-3">
                    <button className="link-btn" onClick={() => task.mutate(() => viewer.open(`/test-requests/${r.id}/attachments/${a.id}`, a.name))}>{t('open')}</button>
                    {r.allowed.edit && (
                      <button className="link-btn !text-red-700"
                        onClick={() => window.confirm(`${t('remove')}: ${a.name}\n${t('confirmAction')}`)
                          && task.mutate(() => api(`/test-requests/${r.id}/attachments/${a.id}`, 'DELETE'))}>{t('remove')}</button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {r.allowed.edit && (
              <div className="space-y-2">
                <Field label={t('addFiles')} hint={t('fileRules')}>
                  <input ref={fileInput} className="input" type="file" multiple accept={ACCEPTED_FILES}
                    onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
                </Field>
                <button className="btn-secondary" disabled={!files.length || task.isPending}
                  onClick={() => task.mutate(async () => {
                    await api(`/test-requests/${r.id}/attachments`, 'POST', filesForm(files));
                    setFiles([]);
                    if (fileInput.current) fileInput.current.value = '';
                  })}>{t('upload')}</button>
              </div>
            )}
          </section>

          <section className="card space-y-3 p-6">
            <h2 className="font-semibold">{t('comments')}</h2>
            {r.comments.map((c) => (
              <div key={c.id} className="rounded-md bg-slate-50 p-3 text-sm">
                <div className="text-xs text-slate-500">{c.userName} · {showDateTime(c.createdAt)}</div>
                <p className="whitespace-pre-wrap break-words">{c.body}</p>
              </div>
            ))}
            {r.allowed.comment && (
              <form className="space-y-2" onSubmit={(e) => {
                e.preventDefault();
                task.mutate(async () => {
                  await api(`/test-requests/${r.id}/comments`, 'POST', { body: comment });
                  setComment('');
                });
              }}>
                <textarea className="input" rows={2} maxLength={2000} required aria-label={t('addComment')} placeholder={t('addComment')}
                  value={comment} onChange={(e) => setComment(e.target.value)} />
                <button className="btn-secondary" disabled={!comment.trim() || task.isPending}>{t('addComment')}</button>
              </form>
            )}
          </section>
        </div>

        <section className="card h-fit p-6">
          <h2 className="mb-3 font-semibold">{t('history')}</h2>
          <ol className="space-y-4 border-l-2 border-slate-200 pl-4">
            {r.history.map((h) => (
              <li key={h.id} className="text-sm">
                <RequestStatusBadge status={h.toStatus} />
                <div className="mt-1 text-xs text-slate-500">{h.userName} · {showDateTime(h.createdAt)}</div>
                {h.remarks && <p className="break-words">{h.remarks}</p>}
                <span className="sr-only">{h.fromStatus ? t(STATUS_LABEL[h.fromStatus]) : ''}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {pending && (
        <ActionDialog requestId={r.id} action={pending.action} version={pending.version}
          onClose={() => { setPending(null); refresh(); }}
          onDone={() => {
            setPending(null);
            refresh();
            navigate(location.pathname, { replace: true, state: null });
          }} />
      )}
    </div>
  );
}

/** The version captured on open ensures users decide on exactly what they reviewed. */
function ActionDialog({ requestId, action, version, onClose, onDone }: {
  requestId: number; action: Action; version: number; onClose: () => void; onDone: () => void;
}) {
  const { t } = useAuth();
  const [remarks, setRemarks] = useState('');
  const required = NEEDS_REASON.includes(action);
  const run = useMutation({
    mutationFn: () => api(`/test-requests/${requestId}/actions`, 'POST', { action, version, remarks: remarks.trim() || undefined }),
    onSuccess: onDone,
  });
  return (
    <Modal title={t(ACTION_LABEL[action])} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <ErrorBox message={run.error ? errorText(run.error) : ''} />
        <p className="text-sm">{t('confirmAction')}</p>
        <Field label={required ? t('reason') : t('optionalRemarks')}>
          <textarea className="input" rows={3} maxLength={1000} required={required} minLength={required ? 3 : undefined}
            value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('close')}</button>
          <button className="btn-primary" disabled={run.isPending}>{t('confirm')}</button>
        </div>
      </form>
    </Modal>
  );
}
