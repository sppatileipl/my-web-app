import { FormEvent, Fragment, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, errorText, fetchAll } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Kind, KIND_LABEL, Layout, LAYOUT_LABEL, StandardOption, Parameter, Scope, Template } from '../lib/testmaster';
import { ErrorBox, Field } from '../components/ui';
import { readTestPlanFile } from '../lib/testplan-excel';

/** Numbers stay as typed text until the form is saved. */
interface Draft {
  id: number; key: string; name: string; clauseNo: string; specification: string; condition: string; kind: Kind; scope: Scope;
  unit: string; decimals: string; min: string; max: string; nominal: string; formula: string; required: boolean;
}

let nextId = 1;
const text = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));
const toDraft = (p?: Parameter, key = ''): Draft => ({
  id: nextId++, key: p?.key ?? key, name: p?.name ?? '', clauseNo: text(p?.clauseNo), specification: text(p?.specification),
  condition: text(p?.condition), kind: p?.kind ?? 'PASS_FAIL', scope: p?.scope ?? 'ROW', unit: text(p?.unit), decimals: text(p?.decimals),
  min: text(p?.min), max: text(p?.max), nominal: text(p?.nominal), formula: text(p?.formula), required: p?.required ?? true,
});
const NUMBER_PATTERN = '\\s*[\\-+]?(\\d+(\\.\\d+)?|\\.\\d+)\\s*';
const MAX_REQUIREMENTS = 60;
/** The first free key, so that the user never has to type one. */
const freeKey = (list: Draft[]) => {
  let n = 1;
  while (list.some((p) => p.key === `test_${n}`)) n++;
  return `test_${n}`;
};
const blankRow = (list: Draft[]) => toDraft(undefined, freeKey(list));
/** A row that still has only the values it was created with. */
const isBlank = (p: Draft) =>
  ![p.name, p.specification, p.condition, p.clauseNo, p.unit, p.min, p.max, p.nominal, p.formula].some((v) => v.trim());
const isNumeric = (k: Kind) => k === 'NUMERIC' || k === 'CALCULATED';
const number = (v: string) => (v.trim() === '' ? null : Number(v));
const toParameter = (d: Draft): Parameter => ({
  key: d.key.trim(), name: d.name, clauseNo: d.clauseNo || null, specification: d.specification || null,
  condition: d.condition || null,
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
    code: template?.code ?? '', name: template?.name ?? '', 
    layout: (template?.layout ?? 'CHECKLIST') as Layout, rowHeading: template?.rowHeading ?? 'Sample No.',
    defaultRows: (template?.defaultRows ?? ['1']).join('\n'),
    procedureText: text(template?.procedureText), acceptanceCriteria: text(template?.acceptanceCriteria),
    referenceStandard: text(template?.referenceStandard), planDate: text(template?.planDate),
    noOfSamples: text(template?.noOfSamples),
    preparedDesignation: text(template?.preparedDesignation), approvedDesignation: text(template?.approvedDesignation),
  });
  const [parameters, setParameters] = useState<Draft[]>(() => template?.parameters.map((p) => toDraft(p)) ?? [blankRow([])]);
  /** Rows whose result settings are shown. */
  const [open, setOpen] = useState<number[]>([]);
  const standards = useQuery({ queryKey: ['master-options', '/test-standards'], queryFn: () => fetchAll<StandardOption>('/test-standards', { status: 'ACTIVE' }) });

  const save = useMutation({
    mutationFn: async () => {
      const { code, defaultRows, planDate, ...rest } = form;
      const body = {
        ...rest, planDate: planDate || null,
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
  /** A plain number of samples also prepares the sample rows 1, 2, 3 ... for result entry. */
  const setSamples = (value: string) => setForm((f) => {
    const n = /^\s*\d+\s*$/.test(value) ? Number(value) : 0;
    const rows = n >= 1 && n <= 200 ? Array.from({ length: n }, (_, i) => String(i + 1)).join('\n') : f.defaultRows;
    return { ...f, noOfSamples: value, defaultRows: rows };
  });
  const change = (id: number, patch: Partial<Draft>) => setParameters((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  // Error messages of the server refer to row numbers, so they are cleared when rows move.
  const reorder = (next: (list: Draft[]) => Draft[]) => { save.reset(); setParameters(next); };
  const move = (index: number, by: number) => reorder((list) => {
    const out = [...list];
    [out[index], out[index + by]] = [out[index + by], out[index]];
    return out;
  });
  const insert = (index: number) => reorder((list) => [...list.slice(0, index), blankRow(list), ...list.slice(index)]);
  const remove = (p: Draft, index: number) => {
    if (!isBlank(p) && !window.confirm(`${t('removeItem')}: ${index + 1}. ${p.name}\n${t('confirmAction')}`)) return;
    reorder((list) => list.filter((x) => x.id !== p.id));
  };
  const toggle = (id: number) => setOpen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const [imported, setImported] = useState<{ count: number } | null>(null);
  const [importError, setImportError] = useState('');
  /** Fills the form from the file. Nothing is saved until the draft is saved. */
  const importExcel = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    if (!file) return;
    setImported(null);
    setImportError('');
    try {
      const plan = await readTestPlanFile(file);
      if (parameters.some((p) => !isBlank(p)) && !window.confirm(t('importReplaceConfirm'))) return;
      const drafts: Draft[] = [];
      for (const row of plan.rows) drafts.push({ ...blankRow(drafts), ...row });
      reorder(() => drafts);
      setOpen([]);
      // A value that the file does not have keeps what is in the form.
      setForm((f) => ({
        ...f, name: plan.title || f.name, referenceStandard: plan.referenceStandard || f.referenceStandard,
        planDate: plan.planDate || f.planDate, preparedDesignation: plan.preparedDesignation || f.preparedDesignation,
        approvedDesignation: plan.approvedDesignation || f.approvedDesignation,
      }));
      setSamples(plan.noOfSamples);
      setImported({ count: drafts.length });
    } catch (e) {
      setImportError(errorText(e));
    }
  };
  const full = parameters.length >= MAX_REQUIREMENTS;
  const cell = 'border border-slate-300 p-2 align-top';

  return (
    <form className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{template ? `${t('edit')}: ${template.code}` : t('newTemplate')}</h1>
        <Link to={template ? `/test-master/templates/${template.id}` : '/test-master'} className="btn-secondary">{t('cancel')}</Link>
      </div>
      <ErrorBox message={standards.error ? errorText(standards.error) : ''} />

      <div className="card space-y-2 p-4">
        <label className="block">
          <span className="text-sm font-semibold">{t('importExcel')}</span>
          <input className="input" type="file" accept=".xlsx" onChange={(e) => void importExcel(e.currentTarget)} />
        </label>
        <p className="text-xs text-slate-600">{t('importExcelHint')}</p>
        <ErrorBox message={importError} />
        {imported && <p role="status" className="text-sm font-medium text-emerald-700">{t('importExcelDone')} ({imported.count})</p>}
      </div>

      <div className="card grid gap-3 p-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Field label={`${t('planTitle')} *`}><input className="input" required maxLength={200} value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
        </div>
        <Field label={t('planReference')}>
          <input className="input" maxLength={200} list="plan-standards" value={form.referenceStandard} onChange={(e) => set('referenceStandard', e.target.value)} />
          <datalist id="plan-standards">{(standards.data ?? []).map((s) => <option key={s.id} value={s.code}>{s.name}</option>)}</datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('planDate')}><input className="input" type="date" value={form.planDate} onChange={(e) => set('planDate', e.target.value)} /></Field>
          <Field label={t('revision')}><input className="input" disabled value={template?.revision ?? 1} /></Field>
        </div>
        <Field label={`${t('code')} *`} hint={t('planCodeHint')}>
          {/* A space or other sign that a code cannot have becomes "-" while typing. */}
          <input className="input font-mono" required minLength={2} maxLength={30} disabled={!!template} value={form.code}
            onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9._-]+/g, '-').replace(/^[._-]+/, ''))} />
        </Field>
      </div>

      <div className="card overflow-x-auto p-4">
        <table className="w-full min-w-[56rem] border-collapse text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className={`${cell} w-14`}>{t('srNo')}</th>
              <th className={`${cell} w-1/5`}>{t('testRequirement')} *</th>
              <th className={cell} colSpan={2}>{t('specification')}</th>
              <th className={`${cell} w-28`}>{t('noOfSamples')}</th>
              <th className={`${cell} w-32`}>{t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            {parameters.map((p, index) => {
              const mine = details.filter((d) => d.field.startsWith(`parameters.${index}.`));
              const shown = open.includes(p.id) || mine.length > 0;
              // A plain text box: the mouse wheel must never change a limit.
              const input = (key: 'unit' | 'decimals' | 'min' | 'max' | 'nominal' | 'clauseNo', max: number, numeric = false) => (
                <input className="input" type="text" inputMode={numeric ? 'decimal' : undefined} pattern={numeric ? NUMBER_PATTERN : undefined}
                  maxLength={max} value={p[key]} onChange={(e) => change(p.id, { [key]: e.target.value })} />
              );
              const area = (key: 'name' | 'specification' | 'condition', label: string, max: number) => (
                <textarea className="input" rows={2} maxLength={max} required={key === 'name'} aria-label={`${index + 1}: ${label}`}
                  value={p[key]} onChange={(e) => change(p.id, { [key]: e.target.value })} />
              );
              return (
                <Fragment key={p.id}>
                  <tr className={mine.length ? 'bg-red-50' : ''}>
                    <td className={`${cell} text-center`}>{index + 1}</td>
                    <td className={cell}>{area('name', t('testRequirement'), 200)}</td>
                    <td className={cell}>{area('specification', t('specification'), 2000)}</td>
                    <td className={cell}>{area('condition', t('conditionColumn'), 2000)}</td>
                    {index === 0 && (
                      // One cell for all rows, as in the lab's test plan. A shown settings row also counts.
                      <td className={cell} rowSpan={parameters.length + parameters.filter((x, i) =>
                        open.includes(x.id) || details.some((d) => d.field.startsWith(`parameters.${i}.`))).length}>
                        <input className="input" maxLength={200} aria-label={t('noOfSamples')} value={form.noOfSamples}
                          onChange={(e) => setSamples(e.target.value)} />
                      </td>
                    )}
                    <td className={cell}>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="link-btn disabled:opacity-40" disabled={index === 0} title={t('moveUp')} aria-label={t('moveUp')} onClick={() => move(index, -1)}>↑</button>
                        <button type="button" className="link-btn disabled:opacity-40" disabled={index === parameters.length - 1} title={t('moveDown')} aria-label={t('moveDown')} onClick={() => move(index, 1)}>↓</button>
                        <button type="button" className="link-btn disabled:opacity-40" disabled={full} onClick={() => insert(index + 1)}>{t('addRowBelow')}</button>
                        <button type="button" className="link-btn !text-red-700" onClick={() => remove(p, index)}>{t('removeItem')}</button>
                        <button type="button" className="link-btn" aria-expanded={shown} onClick={() => toggle(p.id)}>{t('resultSettings')}</button>
                      </div>
                    </td>
                  </tr>
                  {shown && (
                    <tr>
                      <td className={`${cell} bg-slate-50`} />
                      <td className={`${cell} space-y-3 bg-slate-50`} colSpan={3}>
                        <ErrorBox message={mine.map((d) => `${d.field.split('.')[2]}: ${d.message}`).join(' — ')} />
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                          <Field label={`${t('parameterKey')} *`} hint={t('parameterKeyHint')}>
                            <input className="input font-mono" required maxLength={30} pattern="[a-z][a-z0-9_]*" value={p.key}
                              onChange={(e) => change(p.id, { key: e.target.value.toLowerCase() })} />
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
                              <Field label={`${t('formula')} *`} hint={`${t('formulaHelp')}: + - * / ( ) abs sqrt round min max avg`}>
                                <input className="input font-mono" required maxLength={300} value={p.formula} onChange={(e) => change(p.id, { formula: e.target.value })} />
                              </Field>
                            </div>
                          )}
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={p.required} onChange={(e) => change(p.id, { required: e.target.checked })} /> {t('required')}
                        </label>
                      </td>
                      <td className={`${cell} bg-slate-50`} />
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="btn-secondary mt-3" disabled={full} onClick={() => insert(parameters.length)}>{t('addRequirement')}</button>
      </div>

      <div className="card grid gap-3 p-4 md:grid-cols-2">
        <Field label={t('preparedDesignation')} hint={t('preparedByHint')}>
          <input className="input" maxLength={120} value={form.preparedDesignation} onChange={(e) => set('preparedDesignation', e.target.value)} />
        </Field>
        <Field label={t('approvedDesignation')} hint={t('approvedByHint')}>
          <input className="input" maxLength={120} value={form.approvedDesignation} onChange={(e) => set('approvedDesignation', e.target.value)} />
        </Field>
      </div>

      {/* A required field inside a closed section must be shown, or the browser cannot point to it. */}
      <details className="card p-4" onInvalidCapture={(e) => { e.currentTarget.open = true; }}>
        <summary className="cursor-pointer text-sm font-semibold">{t('otherSettings')}</summary>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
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
      </details>

      <ErrorBox message={save.error ? errorText(save.error) : ''} />
      <button className="btn-primary" disabled={save.isPending}>{t('saveDraft')}</button>
    </form>
  );
}
