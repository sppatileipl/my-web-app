import { FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ACCEPTED_FILES, filesForm, PRIORITY_LABEL, RequestDetail } from '../lib/requests';
import { ErrorBox, Field } from '../components/ui';

interface Options {
  departments: { id: number; name: string }[];
  customers: { id: number; code: string; name: string }[];
  products: { id: number; code: string; name: string }[];
  defaultDepartmentId: number | null;
  today: string;
}

export function RequestFormPage() {
  const { t } = useAuth();
  const { id } = useParams();
  const options = useQuery({
    queryKey: ['request-options'], staleTime: 0,
    queryFn: () => api<{ data: Options }>('/test-requests/options').then((r) => r.data),
  });
  const existing = useQuery({
    queryKey: ['request', id], enabled: !!id, staleTime: 0, refetchOnMount: 'always',
    queryFn: () => api<{ data: RequestDetail }>(`/test-requests/${id}`).then((r) => r.data),
  });
  const failure = options.error ?? existing.error;
  if (failure) return <ErrorBox message={errorText(failure)} />;
  // Wait for fresh data so the form never starts from a stale cached version.
  if (!options.data || (id && (!existing.data || !existing.isFetchedAfterMount))) return <p>{t('loading')}</p>;
  if (id && !existing.data!.allowed.edit) return <div className="card p-6">{t('notAllowed')}</div>;
  return <RequestForm key={id ?? 'new'} options={options.data} existing={id ? existing.data! : null} />;
}

function RequestForm({ options, existing }: { options: Options; existing: RequestDetail | null }) {
  const { t } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [version] = useState(existing?.version);
  const [files, setFiles] = useState<File[]>([]);
  const [form, setForm] = useState({
    departmentId: String(existing?.department.id ?? options.defaultDepartmentId ?? options.departments[0]?.id ?? ''),
    projectName: existing?.projectName ?? '',
    customerId: String(existing?.customer?.id ?? ''),
    productId: String(existing?.product.id ?? ''),
    sampleDescription: existing?.sampleDescription ?? '',
    sampleQuantity: String(existing?.sampleQuantity ?? 1),
    testsRequired: existing?.testsRequired ?? '',
    priority: existing?.priority ?? 'NORMAL',
    requiredDate: existing?.requiredDate ?? '',
    remarks: existing?.remarks ?? '',
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        ...form,
        departmentId: Number(form.departmentId),
        customerId: form.customerId ? Number(form.customerId) : null,
        productId: Number(form.productId),
        sampleQuantity: Number(form.sampleQuantity),
        remarks: form.remarks.trim() || null,
      };
      const saved = existing
        ? await api<{ data: { id: number } }>(`/test-requests/${existing.id}`, 'PUT', { ...body, version })
        : await api<{ data: { id: number } }>('/test-requests', 'POST', body);
      let uploadError = '';
      if (files.length) {
        // The draft already exists, so an upload failure must not create a second one.
        try { await api(`/test-requests/${saved.data.id}/attachments`, 'POST', filesForm(files)); }
        catch (e) { uploadError = `${t('draftSavedUploadFailed')} ${errorText(e)}`; }
      }
      return { id: saved.data.id, uploadError };
    },
    onSuccess: ({ id, uploadError }) => {
      client.invalidateQueries({ queryKey: ['requests'] });
      client.removeQueries({ queryKey: ['request', String(id)] });
      navigate(`/requests/${id}`, { state: { uploadError } });
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">{existing ? `${t('editRequest')} ${existing.requestNumber}` : t('newRequest')}</h1>
      <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={submit}>
        <div className="sm:col-span-2"><ErrorBox message={save.error ? errorText(save.error) : ''} /></div>
        <Field label={t('department')}>
          <select className="input" required value={form.departmentId} onChange={set('departmentId')}>
            <option value="">{t('select')}</option>
            {options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        <Field label={t('projectName')}><input className="input" required minLength={2} maxLength={160} value={form.projectName} onChange={set('projectName')} /></Field>
        <Field label={t('customer')}>
          <select className="input" value={form.customerId} onChange={set('customerId')}>
            <option value="">{t('none')}</option>
            {options.customers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
          </select>
        </Field>
        <Field label={t('product')}>
          <select className="input" required value={form.productId} onChange={set('productId')}>
            <option value="">{t('select')}</option>
            {options.products.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
        </Field>
        <Field label={t('sampleDescription')}><input className="input" required minLength={3} maxLength={500} value={form.sampleDescription} onChange={set('sampleDescription')} /></Field>
        <Field label={t('sampleQuantity')}><input className="input" type="number" required min={1} max={100000} step={1} value={form.sampleQuantity} onChange={set('sampleQuantity')} /></Field>
        <div className="sm:col-span-2">
          <Field label={t('testsRequired')}><textarea className="input" rows={4} required minLength={3} maxLength={2000} value={form.testsRequired} onChange={set('testsRequired')} /></Field>
        </div>
        <Field label={t('priority')}>
          <select className="input" value={form.priority} onChange={set('priority')}>
            {Object.entries(PRIORITY_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
          </select>
        </Field>
        <Field label={t('requiredDate')}><input className="input" type="date" required min={options.today} value={form.requiredDate} onChange={set('requiredDate')} /></Field>
        <div className="sm:col-span-2">
          <Field label={t('remarks')}><textarea className="input" rows={2} maxLength={2000} value={form.remarks} onChange={set('remarks')} /></Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t('addFiles')} hint={t('fileRules')}>
            <input className="input" type="file" multiple accept={ACCEPTED_FILES} onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          </Field>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Link to={existing ? `/requests/${existing.id}` : '/requests'} className="btn-secondary">{t('cancel')}</Link>
          <button className="btn-primary" disabled={save.isPending}>{t('saveDraft')}</button>
        </div>
      </form>
    </div>
  );
}
