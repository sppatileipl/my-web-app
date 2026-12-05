import { useRef, useState } from 'react';
import { useFileViewer } from '../components/FileViewer';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Key } from '../i18n/translations';
import { ACCEPTED_FILES, filesForm, showDateTime, showSize } from '../lib/requests';
import { CONDITION_LABEL, EVENT_LABEL, SampleAction, SampleDetail, SAMPLE_ACTION_LABEL } from '../lib/samples';
import { sampleBody, SampleFields, sampleValues } from '../components/SampleFields';
import { SampleStatusBadge } from '../components/SampleStatusBadge';
import { ReportLinks } from '../components/ReportLinks';
import { ErrorBox, Field, Modal } from '../components/ui';

/** Target of the QR code: resolves a sample code to its page. */
export function SampleCodePage() {
  const { t } = useAuth();
  const { code } = useParams();
  const query = useQuery({
    queryKey: ['sample-code', code], staleTime: 0,
    queryFn: () => api<{ data: { id: number } }>(`/samples/by-code/${encodeURIComponent(code!)}`).then((r) => r.data),
  });
  if (query.data) return <Navigate to={`/samples/${query.data.id}`} replace />;
  if (query.error) {
    return <div className="space-y-3"><ErrorBox message={errorText(query.error)} /><Link to="/samples" className="link-btn">← {t('back')}</Link></div>;
  }
  return <p>{t('loading')}</p>;
}

type Dialog =
  | { kind: 'action'; action: SampleAction; version: number }
  | { kind: 'delete'; version: number }
  | { kind: 'edit'; sample: SampleDetail }
  | null;

export function SampleDetailPage() {
  const viewer = useFileViewer();
  const { t, can } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const query = useQuery({
    queryKey: ['sample', id], staleTime: 0, refetchOnMount: 'always',
    queryFn: () => api<{ data: SampleDetail }>(`/samples/${id}`).then((r) => r.data),
  });
  const refresh = () => {
    for (const key of ['samples', 'requests', 'request']) client.invalidateQueries({ queryKey: [key] });
    client.invalidateQueries({ queryKey: ['sample', id] });
  };
  const task = useMutation({ mutationFn: (run: () => Promise<unknown>) => run(), onSettled: refresh });

  if (!query.data) return query.error ? <ErrorBox message={errorText(query.error)} /> : <p>{t('loading')}</p>;
  const s = query.data;
  const uploadError = (location.state as { uploadError?: string } | null)?.uploadError;
  const failure = task.error ?? query.error;

  const facts: [Key, string | number][] = [
    ['sampleDescription', s.description], ['quantity', `${s.quantity} ${s.unit}`],
    ['batchNumber', s.batchNumber ?? '—'], ['serialNumbers', s.serialNumbers ?? '—'],
    ['condition', t(CONDITION_LABEL[s.condition])], ['conditionNotes', s.conditionNotes ?? '—'],
    ['receivedAt', showDateTime(s.receivedAt)], ['receivedFrom', s.receivedFrom],
    ['receivedBy', s.receivedBy], ['storageLocation', s.storageLocation ?? '—'],
    ['product', s.request.product], ['department', s.request.department],
  ];

  return (
    <div className="space-y-4">
      <Link to="/samples" className="link-btn">← {t('back')}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title font-mono">{s.sampleCode}</h1>
          <p className="text-sm text-slate-600">
            <Link to={`/requests/${s.request.id}`} className="link-btn font-mono">{s.request.requestNumber}</Link> · {s.request.projectName}
          </p>
          <div className="mt-2"><SampleStatusBadge status={s.status} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {s.allowed.edit && <button className="btn-secondary" onClick={() => setDialog({ kind: 'edit', sample: s })}>{t('edit')}</button>}
          {s.allowed.actions.map((a) => (
            <button key={a} className={a === 'reject' || a === 'dispose' ? 'btn-danger' : 'btn-secondary'}
              onClick={() => setDialog({ kind: 'action', action: a, version: s.version })}>{t(SAMPLE_ACTION_LABEL[a])}</button>
          ))}
          {s.allowed.delete && <button className="btn-secondary" onClick={() => setDialog({ kind: 'delete', version: s.version })}>{t('delete')}</button>}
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
            {s.retestOf && (
              <p className="mt-4 text-sm">{t('retestOf')} <Link className="link-btn font-mono" to={`/samples/${s.retestOf.id}`}>{s.retestOf.sampleCode}</Link> — {s.retestReason}</p>
            )}
            {!!s.retests.length && (
              <p className="mt-2 text-sm">{t('retests')}: {s.retests.map((r) => <Link key={r.id} className="link-btn mr-3 font-mono" to={`/samples/${r.id}`}>{r.sampleCode}</Link>)}</p>
            )}
          </section>

          <section className="card space-y-3 p-6">
            <h2 className="font-semibold">{t('attachments')}</h2>
            {!s.attachments.length && <p className="text-sm text-slate-500">{t('noRecords')}</p>}
            <ul className="divide-y divide-slate-100">
              {s.attachments.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 break-all">
                    <span className="mr-2 rounded bg-slate-100 px-2 py-0.5 text-xs">{t(a.category === 'PHOTO' ? 'photo' : 'document')}</span>
                    {a.name} <span className="text-slate-500">({showSize(a.sizeBytes)} · {a.uploadedBy})</span>
                  </span>
                  <span className="flex gap-3">
                    <button className="link-btn" onClick={() => task.mutate(() => viewer.open(`/samples/${s.id}/attachments/${a.id}`, a.name))}>{t('open')}</button>
                    {s.allowed.removeAttachment && (
                      <button className="link-btn !text-red-700"
                        onClick={() => window.confirm(`${t('remove')}: ${a.name}\n${t('confirmAction')}`)
                          && task.mutate(() => api(`/samples/${s.id}/attachments/${a.id}`, 'DELETE'))}>{t('remove')}</button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {s.allowed.attach && (
              <div className="space-y-2">
                <Field label={t('addFiles')} hint={t('sampleFileRules')}>
                  <input ref={fileInput} className="input" type="file" multiple accept={ACCEPTED_FILES}
                    onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
                </Field>
                <button className="btn-secondary" disabled={!files.length || task.isPending}
                  onClick={() => task.mutate(async () => {
                    await api(`/samples/${s.id}/attachments`, 'POST', filesForm(files));
                    setFiles([]);
                    if (fileInput.current) fileInput.current.value = '';
                  })}>{t('upload')}</button>
              </div>
            )}
          </section>

          <ReportLinks sampleId={s.id} />

          <section className="card p-6">
            <h2 className="mb-3 font-semibold">{t('tracking')}</h2>
            <ol className="space-y-4 border-l-2 border-slate-200 pl-4">
              {s.events.map((e) => {
                const extras: [Key, string | null][] = [
                  ['storageLocation', e.location], ['handedTo', e.handedTo], ['disposalMethod', e.method],
                  ['referenceNumber', e.referenceNo], ['remarks', e.remarks],
                ];
                return (
                  <li key={e.id} className="text-sm">
                    <div className="font-medium">{EVENT_LABEL[e.eventType] ? t(EVENT_LABEL[e.eventType]) : e.eventType}</div>
                    <div className="text-xs text-slate-500">{e.userName} · {showDateTime(e.createdAt)}</div>
                    {extras.map(([label, value]) => value && <div key={label} className="break-words">{t(label)}: {value}</div>)}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
        <QrLabel sample={s} />
      </div>

      {dialog?.kind === 'action' && (
        <ActionDialog sampleId={s.id} action={dialog.action} version={dialog.version}
          onClose={() => { setDialog(null); refresh(); }} onDone={() => { setDialog(null); refresh(); }} />
      )}
      {dialog?.kind === 'edit' && (
        <EditDialog sample={dialog.sample} onClose={() => { setDialog(null); refresh(); }} onDone={() => { setDialog(null); refresh(); }} />
      )}
      {dialog?.kind === 'delete' && can('samples.delete') && (
        <DeleteDialog sampleId={s.id} version={dialog.version} onClose={() => { setDialog(null); refresh(); }}
          onDone={() => {
            for (const key of ['samples', 'requests', 'request']) client.invalidateQueries({ queryKey: [key] });
            navigate('/samples', { replace: true });
          }} />
      )}
    </div>
  );
}

function QrLabel({ sample }: { sample: SampleDetail }) {
  const { t } = useAuth();
  const qr = useQuery({
    queryKey: ['sample-qr', sample.id],
    queryFn: () => api<{ data: { text: string; dataUrl: string } }>(`/samples/${sample.id}/qr`).then((r) => r.data),
  });
  const print = () => {
    document.body.classList.add('printing-label');
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-label'), { once: true });
    window.print();
  };
  return (
    <section className="card h-fit space-y-3 p-6">
      <h2 className="font-semibold">{t('qrLabel')}</h2>
      <ErrorBox message={qr.error ? errorText(qr.error) : ''} />
      {qr.data && (
        <>
          <div id="print-label" className="mx-auto w-56 rounded border border-slate-300 bg-white p-2 text-center text-black">
            <img src={qr.data.dataUrl} alt={`QR ${sample.sampleCode}`} className="mx-auto w-full" />
            <div className="font-mono text-base font-bold">{sample.sampleCode}</div>
            <div className="text-xs">{sample.request.requestNumber}</div>
            <div className="break-words text-xs">{sample.request.product}</div>
            {sample.batchNumber && <div className="break-words text-xs">{sample.batchNumber}</div>}
          </div>
          <button className="btn-secondary w-full" onClick={print}>{t('printLabel')}</button>
          <p className="break-all text-xs text-slate-500">{qr.data.text}</p>
        </>
      )}
    </section>
  );
}

function ActionDialog({ sampleId, action, version, onClose, onDone }: {
  sampleId: number; action: SampleAction; version: number; onClose: () => void; onDone: () => void;
}) {
  const { t } = useAuth();
  const [form, setForm] = useState({ location: '', handedTo: '', method: '', referenceNo: '', remarks: '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const run = useMutation({
    mutationFn: () => api(`/samples/${sampleId}/actions`, 'POST', {
      action, version, ...Object.fromEntries(Object.entries(form).filter(([, v]) => v.trim())),
    }),
    onSuccess: onDone,
  });
  const remarksRequired = ['hold', 'reject', 'dispose'].includes(action);
  return (
    <Modal title={t(SAMPLE_ACTION_LABEL[action])} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <ErrorBox message={run.error ? errorText(run.error) : ''} />
        {(action === 'store' || action === 'move') && <Field label={t('storageLocation')}><input className="input" required minLength={2} maxLength={120} value={form.location} onChange={set('location')} /></Field>}
        {action === 'return' && <Field label={t('handedTo')}><input className="input" required minLength={2} maxLength={120} value={form.handedTo} onChange={set('handedTo')} /></Field>}
        {action === 'dispose' && <Field label={t('disposalMethod')}><input className="input" required minLength={2} maxLength={120} value={form.method} onChange={set('method')} /></Field>}
        {(action === 'return' || action === 'dispose') && <Field label={t('referenceNumber')}><input className="input" maxLength={80} value={form.referenceNo} onChange={set('referenceNo')} /></Field>}
        <Field label={remarksRequired ? t('reason') : t('optionalRemarks')}>
          <textarea className="input" rows={3} maxLength={1000} required={remarksRequired} minLength={remarksRequired ? 2 : undefined} value={form.remarks} onChange={set('remarks')} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('close')}</button>
          <button className="btn-primary" disabled={run.isPending}>{t('confirm')}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditDialog({ sample, onClose, onDone }: { sample: SampleDetail; onClose: () => void; onDone: () => void }) {
  const { t } = useAuth();
  const [values, setValues] = useState(() => sampleValues(sample));
  const save = useMutation({
    mutationFn: () => api(`/samples/${sample.id}`, 'PUT', { ...sampleBody(values), version: sample.version }),
    onSuccess: onDone,
  });
  return (
    <Modal title={t('editSample')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <ErrorBox message={save.error ? errorText(save.error) : ''} />
        <SampleFields values={values} onChange={setValues} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button className="btn-primary" disabled={save.isPending}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteDialog({ sampleId, version, onClose, onDone }: {
  sampleId: number; version: number; onClose: () => void; onDone: () => void;
}) {
  const { t } = useAuth();
  const [reason, setReason] = useState('');
  const run = useMutation({ mutationFn: () => api(`/samples/${sampleId}`, 'DELETE', { reason, version }), onSuccess: onDone });
  return (
    <Modal title={t('delete')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <ErrorBox message={run.error ? errorText(run.error) : ''} />
        <Field label={t('reason')}><textarea className="input" rows={3} required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('close')}</button>
          <button className="btn-danger" disabled={run.isPending}>{t('delete')}</button>
        </div>
      </form>
    </Modal>
  );
}
