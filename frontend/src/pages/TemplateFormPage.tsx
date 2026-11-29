import { FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, errorText, fetchAll } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Kind, KIND_LABEL, Layout, LAYOUT_LABEL, Method, Parameter, Scope, Template } from '../lib/testmaster';
import { ErrorBox, Field } from '../components/ui';

/** Numbers stay as typed text until the form is saved. */
interface Draft {
  id: number; key: string; name: string; clauseNo: string; specification: string; kind: Kind; scope: Scope;
  unit: string; decimals: string; min: string; max: string; nominal: string; formula: string; required: boolean;
}

let nextId = 1;
const text = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));
const toDraft = (p?: Parameter): Draft => ({
  id: nextId++, key: p?.key ?? '', name: p?.name ?? '', clauseNo: text(p?.clauseNo), specification: text(p?.specification),
  kind: p?.kind ?? 'NUMERIC', scope: p?.scope ?? 'ROW', unit: text(p?.unit), decimals: text(p?.decimals),
  min: text(p?.min), max: text(p?.max), nominal: text(p?.nominal), formula: text(p?.formula), required: p?.required ?? true,
});
const NUMBER_PATTERN = '\\s*[\\-+]?(\\d+(\\.\\d+)?|\\.\\d+)\\s*';
const isNumeric = (k: Kind) => k === 'NUMERIC' || k === 'CALCULATED';
const number = (v: string) => (v.trim() === '' ? null : Number(v));
const toParameter = (d: Draft): Parameter => ({
  key: d.key.trim(), name: d.name, clauseNo: d.clauseNo || null, specification: d.specification || null,
  kind: d.kind, scope: d.scope, unit: isNumeric(d.kind) ? d.unit || null : null,
  decimals: isNumeric(d.kind) ? number(d.decimals) : null,
  min: isNumeric(d.kind) ? number(d.min) : null, max: isNumeric(d.kind) ? number(d.max) : null,
  nominal: isNumeric(d.kind) ? number(d.nominal) : null,
  formula: d.kind === 'CALCULATED' ? d.formula || null : null, required: d.required,
});

export function TemplateFormPage() {
  const { id } = useParams();
  const { t } = useAuth();
  const existing = useQuery({
    queryKey: ['test-template', id], enabled: !!id, refetchOnMount: 'always', refetchOnWindowFocus: false,
    queryFn: async () => (await api<{ data: Template }>(`/test-templates/${id}`)).data,
  });
  if (id && existing.error) return <ErrorBox message={errorText(existing.error)} />;
  // The form copies its starting values once, so wait for the current record.
  if (id && !existing.isFetchedAfterMount) return <p className="text-slate-500">{t('loading')}</p>;
  if (existing.data && id && existing.data.status !== 'DRAFT') return <ErrorBox message={t('onlyDraftEditable')} />;
  return <Editor key={id ?? 'new'} template={id ? existing.data! : null} />;
}

function Editor({ template }: { template: Template | null }) {
  const { t } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [form, setForm] = useState({
    code: template?.code ?? '', name: template?.name ?? '', methodId: text(template?.methodId),
    layout: (template?.layout ?? 'TABLE') as Layout, rowHeading: template?.rowHeading ?? 'Sample No.',
    defaultRows: (template?.defaultRows ?? ['1']).join('\n'),
    procedureText: text(template?.procedureText), acceptanceCriteria: text(template?.acceptanceCriteria),
  });
  const [parameters, setParameters] = useState<Draft[]>(() => template?.parameters.map(toDraft) ?? [toDraft()]);
  const methods = useQuery({ queryKey: ['master-options', '/test-methods'], queryFn: () => fetchAll<Method>('/test-methods', { status: 'ACTIVE' }) });

  const save = useMutation({
    mutationFn: async () => {
      const { code, methodId, defaultRows, ...rest } = form;
      const body = {
        ...rest, methodId: Number(methodId),
        defaultRows: defaultRows.split('\n').map((r) => r.trim()).filter(Boolean),
        parameters: parameters.map(toParameter),
      };
      return (await (template
        ? api<{ data: { id: number } }>(`/test-templates/${template.id}`, 'PUT', { ...body, version: template.version })
        : api<{ data: { id: number } }>('/test-templates', 'POST', { ...body, code }))).data;
    },
    onSuccess: (r) => {
      client.invalidateQueries({ queryKey: ['test-templates'] });
      client.removeQueries({ queryKey: ['test-template'] });
      navigate(`/test-master/templates/${r.id}`);
    },
  });

  const details = save.error instanceof ApiError ? save.error.details ?? [] : [];
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const change = (id: number, patch: Partial<Draft>) => setParameters((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const move = (index: number, by: number) => setParameters((list) => {
    const out = [...list];
    [out[index], out[index + by]] = [out[index + by], out[index]];
    return out;
  });
  const methodList = methods.data ?? [];

  return (
    <form className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{template ? `${t('edit')}: ${template.code}` : t('newTemplate')}</h1>
        <Link to={template ? `/test-master/templates/${template.id}` : '/test-master'} className="btn-secondary">{t('cancel')}</Link>
      </div>
      <ErrorBox message={methods.error ? errorText(methods.error) : ''} />

      <div className="card grid gap-3 p-4 md:grid-cols-2">
        <Field label={`${t('code')} *`}>
          <input className="input font-mono" required maxLength={30} disabled={!!template} value={form.code}
            onChange={(e) => set('code', e.target.value.toUpperCase())} />
        </Field>
        <Field label={`${t('name')} *`}><input className="input" required maxLength={200} value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label={`${t('testMethod')} *`}>
          <select className="input" required value={form.methodId} onChange={(e) => set('methodId', e.target.value)}>
            <option value="">—</option>
            {methodList.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
            {template && !methodList.some((m) => m.id === template.methodId) && (
              <option value={template.methodId}>{template.methodCode} · {template.methodName}</option>
            )}
          </select>
        </Field>
        <Field label={t('resultLayout')}>
          <select className="input" value={form.layout} onChange={(e) => set('layout', e.target.value)}>
            {Object.entries(LAYOUT_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
          </select>
        </Field>
        <Field label={`${t('rowHeading')} *`} hint={t('rowHeadingHint')}>
          <input className="input" required maxLength={60} value={form.rowHeading} onChange={(e) => set('rowHeading', e.target.value)} />
        </Field>
        <Field label={t('defaultRows')} hint={t('defaultRowsHint')}>
          <textarea className="input" rows={3} maxLength={2000} value={form.defaultRows} onChange={(e) => set('defaultRows', e.target.value)} />
        </Field>
        <Field label={t('procedureText')}>
          <textarea className="input" rows={4} maxLength={4000} value={form.procedureText} onChange={(e) => set('procedureText', e.target.value)} />
        </Field>
        <Field label={t('acceptanceCriteria')}>
          <textarea className="input" rows={4} maxLength={2000} value={form.acceptanceCriteria} onChange={(e) => set('acceptanceCriteria', e.target.value)} />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t('parameters')} ({parameters.length})</h2>
        <p className="text-sm text-slate-600">{t('formulaHelp')}: <span className="font-mono">+ - * / ( ) abs sqrt round min max avg</span></p>
      </div>

      {parameters.map((p, index) => {
        const mine = details.filter((d) => d.field.startsWith(`parameters.${index}.`));
        // A plain text box: the mouse wheel must never change a limit.
        const input = (key: 'unit' | 'decimals' | 'min' | 'max' | 'nominal' | 'clauseNo', max: number, numeric = false) => (
          <input className="input" type="text" inputMode={numeric ? 'decimal' : undefined} pattern={numeric ? NUMBER_PATTERN : undefined}
            maxLength={max} value={p[key]} onChange={(e) => change(p.id, { [key]: e.target.value })} />
        );
        return (
          <fieldset key={p.id} className={`card space-y-3 p-4 ${mine.length ? 'border-red-400' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-semibold">{t('parameter')} {index + 1}</legend>
              <div className="flex gap-3">
                <button type="button" className="link-btn disabled:opacity-40" disabled={index === 0} onClick={() => move(index, -1)}>↑ {t('moveUp')}</button>
                <button type="button" className="link-btn disabled:opacity-40" disabled={index === parameters.length - 1} onClick={() => move(index, 1)}>↓ {t('moveDown')}</button>
                <button type="button" className="link-btn !text-red-700" onClick={() => setParameters((l) => l.filter((x) => x.id !== p.id))}>{t('removeItem')}</button>
              </div>
            </div>
            <ErrorBox message={mine.map((d) => `${d.field.split('.')[2]}: ${d.message}`).join(' — ')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={`${t('name')} *`}><input className="input" required maxLength={200} value={p.name} onChange={(e) => change(p.id, { name: e.target.value })} /></Field>
              <Field label={`${t('parameterKey')} *`} hint={t('parameterKeyHint')}>
                <input className="input font-mono" required maxLength={30} pattern="[a-z][a-z0-9_]*" value={p.key}
                  onChange={(e) => change(p.id, { key: e.target.value.toLowerCase() })} />
              </Field>
              <Field label={t('parameterKind')}>
                <select className="input" value={p.kind} onChange={(e) => change(p.id, { kind: e.target.value as Kind })}>
                  {Object.entries(KIND_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
                </select>
              </Field>
              <Field label={t('scope')}>
                <select className="input" value={p.scope} onChange={(e) => change(p.id, { scope: e.target.value as Scope })}>
                  <option value="ROW">{t('scopeRow')}</option>
                  <option value="COMMON">{t('scopeCommon')}</option>
                </select>
              </Field>
              {isNumeric(p.kind) && (
                <>
                  <Field label={t('unit')}>{input('unit', 30)}</Field>
                  <Field label={t('minimum')}>{input('min', 30, true)}</Field>
                  <Field label={t('maximum')}>{input('max', 30, true)}</Field>
                  <Field label={t('nominal')}>{input('nominal', 30, true)}</Field>
                  <Field label={t('decimals')}>
                    <select className="input" value={p.decimals} onChange={(e) => change(p.id, { decimals: e.target.value })}>
                      <option value="">—</option>
                      {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </Field>
                </>
              )}
              <Field label={t('clauseNo')}>{input('clauseNo', 40)}</Field>
              {p.kind === 'CALCULATED' && (
                <div className="sm:col-span-2">
                  <Field label={`${t('formula')} *`}>
                    <input className="input font-mono" required maxLength={300} value={p.formula} onChange={(e) => change(p.id, { formula: e.target.value })} />
                  </Field>
                </div>
              )}
            </div>
            <Field label={t('specification')}>
              <textarea className="input" rows={2} maxLength={2000} value={p.specification} onChange={(e) => change(p.id, { specification: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={p.required} onChange={(e) => change(p.id, { required: e.target.checked })} /> {t('required')}
            </label>
          </fieldset>
        );
      })}
      <button type="button" className="btn-secondary" disabled={parameters.length >= 60}
        onClick={() => setParameters((l) => [...l, toDraft()])}>{t('addParameter')}</button>

      <ErrorBox message={save.error ? errorText(save.error) : ''} />
      <button className="btn-primary" disabled={save.isPending}>{t('saveDraft')}</button>
    </form>
  );
}
