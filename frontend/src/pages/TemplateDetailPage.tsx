import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDateTime } from '../lib/requests';
import { KIND_LABEL, LAYOUT_LABEL, limitText, Template } from '../lib/testmaster';
import { TemplateStatusBadge } from '../components/TestMasterBadges';
import { TemplateTryOut } from '../components/TemplateTryOut';
import { ErrorBox, Field, Modal } from '../components/ui';

export function TemplateDetailPage() {
  const { id } = useParams();
  // A new key clears try-out values when moving between templates or revisions.
  return <Detail key={id} id={id!} />;
}

function Detail({ id }: { id: string }) {
  const { t, can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [copying, setCopying] = useState(false);
  const query = useQuery({
    queryKey: ['test-template', id], refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: Template }>(`/test-templates/${id}`)).data,
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ['test-templates'] });
    client.invalidateQueries({ queryKey: ['test-template'] });
  };
  const action = useMutation({
    mutationFn: (name: 'activate' | 'retire') => api(`/test-templates/${id}/${name}`, 'POST', { version: query.data!.version }),
    onSettled: refresh,
  });
  const revise = useMutation({
    mutationFn: async () => (await api<{ data: { id: number } }>(`/test-templates/${id}/revisions`, 'POST')).data,
    onSuccess: (r) => { refresh(); navigate(`/test-master/templates/${r.id}`); },
  });
  const remove = useMutation({
    mutationFn: () => api(`/test-templates/${id}`, 'DELETE', { version: query.data!.version }),
    onSuccess: () => { client.removeQueries({ queryKey: ['test-template', id] }); client.invalidateQueries({ queryKey: ['test-templates'] }); navigate('/test-master'); },
  });

  const tpl = query.data;
  if (!tpl) {
    return query.error ? <ErrorBox message={errorText(query.error)} /> : <p className="text-slate-500">{t('loading')}</p>;
  }
  const manage = can('testmaster.manage');
  const draft = tpl.status === 'DRAFT';
  const hasDraft = tpl.revisions.some((r) => r.status === 'DRAFT');
  const busy = action.isPending || revise.isPending || remove.isPending;
  const failure = action.error ?? revise.error ?? remove.error ?? query.error;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{tpl.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="font-mono">{tpl.code}</span> · {t('revision')} {tpl.revision} <TemplateStatusBadge status={tpl.status} />
          </p>
        </div>
        <Link to="/test-master" className="btn-secondary">{t('testTemplates')}</Link>
      </div>

      {draft && <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{t('draftWarning')}</div>}
      <ErrorBox message={failure ? errorText(failure) : ''} />

      {manage && (
        <div className="flex flex-wrap gap-2">
          {draft && <Link to={`/test-master/templates/${tpl.id}/edit`} className="btn-secondary">{t('edit')}</Link>}
          {draft && (
            <button className="btn-primary" disabled={busy}
              onClick={() => window.confirm(t('activateConfirm')) && action.mutate('activate')}>{t('activate')}</button>
          )}
          {!draft && !hasDraft && <button className="btn-primary" disabled={busy} onClick={() => revise.mutate()}>{t('newRevision')}</button>}
          <button className="btn-secondary" disabled={busy} onClick={() => setCopying(true)}>{t('copyTemplate')}</button>
          {tpl.status === 'ACTIVE' && (
            <button className="btn-danger" disabled={busy}
              onClick={() => window.confirm(`${t('retire')}: ${tpl.code}\n${t('confirmAction')}`) && action.mutate('retire')}>{t('retire')}</button>
          )}
          {draft && (
            <button className="btn-danger" disabled={busy}
              onClick={() => window.confirm(`${t('delete')}: ${tpl.code}\n${t('confirmAction')}`) && remove.mutate()}>{t('delete')}</button>
          )}
        </div>
      )}

      <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2">
        {([
          [t('testType'), tpl.testTypeName], [t('testMethod'), `${tpl.methodCode} · ${tpl.methodName}`],
          [t('standard'), tpl.standardCode ?? '—'], [t('resultLayout'), t(LAYOUT_LABEL[tpl.layout])],
          [t('rowHeading'), tpl.rowHeading], [t('defaultRows'), tpl.defaultRows.join(', ') || '—'],
          [t('procedureText'), tpl.procedureText ?? '—'], [t('acceptanceCriteria'), tpl.acceptanceCriteria ?? '—'],
          [t('activatedBy'), tpl.activatedBy ? `${tpl.activatedBy} · ${showDateTime(tpl.activatedAt!)}` : '—'],
        ] as const).map(([label, value]) => (
          <div key={label}><div className="text-xs uppercase text-slate-500">{label}</div><div className="whitespace-pre-line">{value}</div></div>
        ))}
        <div>
          <div className="text-xs uppercase text-slate-500">{t('revisions')}</div>
          <div className="flex flex-wrap gap-2">
            {tpl.revisions.map((r) => (
              <Link key={r.id} to={`/test-master/templates/${r.id}`} className={r.id === tpl.id ? 'font-semibold' : 'link-btn'}>
                {r.revision} <TemplateStatusBadge status={r.status} />
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              {[t('parameter'), t('parameterKey'), t('parameterKind'), t('limits'), t('nominal'), t('formula'), t('required')]
                .map((h) => <th key={h} className="th">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tpl.parameters.map((p) => (
              <tr key={p.key} className="align-top">
                <td className="td">
                  <div>{p.clauseNo ? `${p.clauseNo} · ` : ''}{p.name}</div>
                  {p.specification && <div className="max-w-md whitespace-pre-line text-xs text-slate-500">{p.specification}</div>}
                </td>
                <td className="td font-mono">{p.key}</td>
                <td className="td">{t(KIND_LABEL[p.kind])}{p.scope === 'COMMON' ? ` · ${t('scopeCommon')}` : ''}</td>
                <td className="td whitespace-nowrap">{limitText(p)}</td>
                <td className="td">{p.nominal ?? '—'}</td>
                <td className="td font-mono text-xs">{p.formula ?? '—'}</td>
                <td className="td">{p.required ? t('yes') : t('no')}</td>
              </tr>
            ))}
            {!tpl.parameters.length && <tr><td colSpan={7} className="td text-center text-slate-500">{t('noRecords')}</td></tr>}
          </tbody>
        </table>
      </div>

      {tpl.parameters.length > 0 && <TemplateTryOut key={tpl.version} template={tpl} />}
      {copying && <CopyDialog template={tpl} onClose={() => setCopying(false)} onCopied={(newId) => { setCopying(false); refresh(); navigate(`/test-master/templates/${newId}`); }} />}
    </div>
  );
}

function CopyDialog({ template, onClose, onCopied }: { template: Template; onClose: () => void; onCopied: (id: number) => void }) {
  const { t } = useAuth();
  const [code, setCode] = useState('');
  const [name, setName] = useState(template.name);
  const copy = useMutation({
    mutationFn: async () => (await api<{ data: { id: number } }>(`/test-templates/${template.id}/copy`, 'POST', { code, name })).data,
    onSuccess: (r) => onCopied(r.id),
  });
  return (
    <Modal title={t('copyTemplate')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); copy.mutate(); }}>
        <p className="text-sm text-slate-600">{t('copyHint')}</p>
        <ErrorBox message={copy.error ? errorText(copy.error) : ''} />
        <Field label={`${t('code')} *`}>
          <input className="input font-mono" required maxLength={30} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </Field>
        <Field label={`${t('name')} *`}>
          <input className="input" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button className="btn-primary" disabled={copy.isPending}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}
