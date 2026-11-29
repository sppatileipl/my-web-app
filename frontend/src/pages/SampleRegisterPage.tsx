import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ACCEPTED_FILES, filesForm } from '../lib/requests';
import { sampleBody, SampleFields, sampleValues, SampleValues } from '../components/SampleFields';
import { ErrorBox, Field } from '../components/ui';

interface Receivable {
  id: number; requestNumber: string; projectName: string; department: string; product: string; requester: string;
  sampleDescription: string; requestedQuantity: number; receivedQuantity: number;
}

export function SampleRegisterPage() {
  const { t } = useAuth();
  const [search] = useSearchParams();
  const query = useQuery({
    queryKey: ['receivable-requests'], staleTime: 0, refetchOnMount: 'always',
    queryFn: () => api<{ data: Receivable[] }>('/samples/receivable-requests').then((r) => r.data),
  });
  if (query.error) return <ErrorBox message={errorText(query.error)} />;
  if (!query.data || !query.isFetchedAfterMount) return <p>{t('loading')}</p>;
  if (!query.data.length) return <div className="card p-6">{t('noReceivable')}</div>;
  return <RegisterForm requests={query.data} initialId={search.get('requestId') ?? ''} />;
}

function RegisterForm({ requests, initialId }: { requests: Receivable[]; initialId: string }) {
  const { t } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const initial = requests.find((r) => String(r.id) === initialId);
  const [requestId, setRequestId] = useState(initial ? String(initial.id) : '');
  const [values, setValues] = useState<SampleValues>(() => sampleValues(undefined, initial ? {
    description: initial.sampleDescription, receivedFrom: initial.requester,
  } : {}));
  const [extra, setExtra] = useState({ storageLocation: '', retestOfCode: '', retestReason: '' });
  const [files, setFiles] = useState<File[]>([]);
  const selected = requests.find((r) => String(r.id) === requestId);

  const choose = (id: string) => {
    setRequestId(id);
    const r = requests.find((x) => String(x.id) === id);
    if (r) setValues({ ...values, description: r.sampleDescription, receivedFrom: r.requester });
  };

  const save = useMutation({
    mutationFn: async () => {
      const saved = await api<{ data: { id: number } }>('/samples', 'POST', {
        ...sampleBody(values), requestId: Number(requestId),
        storageLocation: extra.storageLocation.trim() || null,
        retestOfCode: extra.retestOfCode.trim() || null,
        retestReason: extra.retestReason.trim() || null,
      });
      let uploadError = '';
      if (files.length) {
        // The sample already exists, so a failed upload must not register it twice.
        try { await api(`/samples/${saved.data.id}/attachments`, 'POST', filesForm(files)); }
        catch (e) { uploadError = `${t('sampleSavedUploadFailed')} ${errorText(e)}`; }
      }
      return { id: saved.data.id, uploadError };
    },
    onSuccess: ({ id, uploadError }) => {
      for (const key of ['samples', 'requests', 'request']) client.invalidateQueries({ queryKey: [key] });
      navigate(`/samples/${id}`, { replace: true, state: { uploadError } });
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">{t('registerSample')}</h1>
      <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={submit}>
        <div className="sm:col-span-2"><ErrorBox message={save.error ? errorText(save.error) : ''} /></div>
        <div className="sm:col-span-2">
          <Field label={t('testRequest')}>
            <select className="input" required value={requestId} onChange={(e) => choose(e.target.value)}>
              <option value="">{t('select')}</option>
              {requests.map((r) => <option key={r.id} value={r.id}>{r.requestNumber} · {r.product} · {r.department}</option>)}
            </select>
          </Field>
          {selected && (
            <p className="mt-2 text-sm text-slate-600">
              {selected.projectName} · {t('requestedQuantity')}: {selected.requestedQuantity} · {t('receivedQuantity')}: {selected.receivedQuantity}
            </p>
          )}
        </div>
        <SampleFields values={values} onChange={setValues} />
        <Field label={t('storageLocation')}><input className="input" maxLength={120} value={extra.storageLocation} onChange={(e) => setExtra({ ...extra, storageLocation: e.target.value })} /></Field>
        <Field label={t('retestOfCode')}><input className="input font-mono" maxLength={20} placeholder="SMP-2026-0001" value={extra.retestOfCode} onChange={(e) => setExtra({ ...extra, retestOfCode: e.target.value })} /></Field>
        {extra.retestOfCode.trim() && (
          <div className="sm:col-span-2">
            <Field label={t('retestReason')}><input className="input" required minLength={3} maxLength={500} value={extra.retestReason} onChange={(e) => setExtra({ ...extra, retestReason: e.target.value })} /></Field>
          </div>
        )}
        <div className="sm:col-span-2">
          <Field label={t('addFiles')} hint={t('sampleFileRules')}>
            <input className="input" type="file" multiple accept={ACCEPTED_FILES} onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          </Field>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Link to="/samples" className="btn-secondary">{t('cancel')}</Link>
          <button className="btn-primary" disabled={save.isPending}>{t('save')}</button>
        </div>
      </form>
    </div>
  );
}
