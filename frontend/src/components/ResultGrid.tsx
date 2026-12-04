/**
 * Entry grid for the parameters of a template. Used to try a template now, and meant
 * for result entry in Phase 5B. Verdicts and calculated values come from the server.
 */
import { useAuth } from '../lib/auth';
import {
  CellResult, Entries, Entry, Evaluation, Layout, limitText, Parameter, Verdict, VERDICT_LABEL,
} from '../lib/testmaster';
import { VerdictBadge } from './TestMasterBadges';

export interface GridRow { id: number; label: string; values: Entries }

interface Props {
  layout: Layout; rowHeading: string; parameters: Parameter[];
  common: Entries; rows: GridRow[]; result: Evaluation | null;
  onCommon: (values: Entries) => void; onRows: (rows: GridRow[]) => void;
}

let nextId = 1;
export const newRow = (label: string): GridRow => ({ id: nextId++, label, values: {} });

function Cell({ parameter, entry, result, label, onChange }: {
  parameter: Parameter; entry: Entry; result?: CellResult; label: string; onChange: (e: Entry) => void;
}) {
  const { t } = useAuth();
  const choices: Verdict[] = parameter.kind === 'PASS_FAIL' ? ['PASS', 'FAIL', 'NA'] : ['PASS', 'FAIL', 'OBSERVATION', 'NA'];
  const verdictSelect = (
    <select className="input min-w-28" aria-label={`${label}: ${t('verdict')}`} value={entry.verdict ?? ''}
      onChange={(e) => onChange({ ...entry, verdict: (e.target.value || null) as Verdict | null })}>
      <option value="">—</option>
      {choices.map((v) => <option key={v} value={v}>{t(VERDICT_LABEL[v])}</option>)}
    </select>
  );
  return (
    <div className="space-y-1">
      {parameter.kind === 'CALCULATED' ? (
        <div className="min-w-24 rounded-md bg-slate-100 px-3 py-2 font-mono text-sm">{result?.display || '—'}</div>
      ) : parameter.kind === 'PASS_FAIL' ? (
        <>
          <input className="input min-w-40" maxLength={500} aria-label={label} placeholder={t('readingOptional')}
            value={entry.value ?? ''} onChange={(e) => onChange({ ...entry, value: e.target.value })} />
          {verdictSelect}
        </>
      ) : parameter.kind === 'OBSERVATION' ? (
        <>
          <textarea className="input min-w-52" rows={2} maxLength={500} aria-label={label} value={entry.value ?? ''}
            onChange={(e) => onChange({ ...entry, value: e.target.value })} />
          {verdictSelect}
        </>
      ) : (
        <input className="input min-w-24" maxLength={parameter.kind === 'TEXT' ? 500 : 40} aria-label={label}
          inputMode={parameter.kind === 'NUMERIC' ? 'text' : undefined} value={entry.value ?? ''}
          onChange={(e) => onChange({ ...entry, value: e.target.value })} />
      )}
      {parameter.kind !== 'TEXT' && <VerdictBadge verdict={result?.verdict ?? null} />}
      {result?.problem && <p className="max-w-60 text-xs text-red-700">{result.problem}</p>}
    </div>
  );
}

const Heading = ({ p }: { p: Parameter }) => (
  <>
    <div className="font-semibold">{p.clauseNo ? `${p.clauseNo} · ` : ''}{p.name}</div>
    {(p.min !== null || p.max !== null) && <div className="text-xs font-normal text-slate-500">{limitText(p)}</div>}
    {(p.min === null && p.max === null && p.unit) && <div className="text-xs font-normal text-slate-500">{p.unit}</div>}
    {(p.specification || p.condition) && <div className="max-w-xl whitespace-pre-line text-xs font-normal text-slate-500">{[p.specification, p.condition].filter(Boolean).join('\n')}</div>}
  </>
);

export function ResultGrid(props: Props) {
  const { t } = useAuth();
  const { parameters, rows, result, common } = props;
  const commonParameters = parameters.filter((p) => p.scope === 'COMMON');
  const rowParameters = parameters.filter((p) => p.scope === 'ROW');
  const update = (id: number, change: Partial<GridRow>) => props.onRows(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const setValue = (row: GridRow, key: string, entry: Entry) => update(row.id, { values: { ...row.values, [key]: entry } });
  const addRow = () => {
    // The first free number that is not already a label.
    let n = rows.length + 1;
    while (rows.some((r) => r.label === String(n))) n++;
    props.onRows([...rows, newRow(String(n))]);
  };
  const labelInput = (row: GridRow) => (
    <input className="input min-w-28" maxLength={60} required aria-label={props.rowHeading} value={row.label}
      onChange={(e) => update(row.id, { label: e.target.value })} />
  );
  const removeButton = (row: GridRow) => (
    <button type="button" className="link-btn !text-red-700" onClick={() => props.onRows(rows.filter((r) => r.id !== row.id))}>
      {t('removeItem')}
    </button>
  );

  return (
    <div className="space-y-4">
      {commonParameters.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {commonParameters.map((p) => (
            <div key={p.key} className="space-y-1 text-sm">
              <Heading p={p} />
              <Cell parameter={p} label={p.name} entry={common[p.key] ?? {}} result={result?.common[p.key]}
                onChange={(entry) => props.onCommon({ ...common, [p.key]: entry })} />
            </div>
          ))}
        </div>
      )}

      {rowParameters.length > 0 && props.layout === 'CHECKLIST' && rows.map((row, i) => (
        <fieldset key={row.id} className="space-y-3 rounded-md border border-slate-200 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium">{props.rowHeading}</span>{labelInput(row)}
            <VerdictBadge verdict={result?.rows[i]?.verdict ?? null} />
            {removeButton(row)}
          </div>
          {rowParameters.map((p) => (
            <div key={p.key} className="grid gap-2 border-t border-slate-100 pt-3 text-sm md:grid-cols-2">
              <div><Heading p={p} /></div>
              <Cell parameter={p} label={`${row.label} ${p.name}`} entry={row.values[p.key] ?? {}}
                result={result?.rows[i]?.values[p.key]} onChange={(e) => setValue(row, p.key, e)} />
            </div>
          ))}
        </fieldset>
      ))}

      {rowParameters.length > 0 && props.layout !== 'CHECKLIST' && (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-2 py-2">{props.rowHeading}</th>
                {rowParameters.map((p) => <th key={p.key} className="px-2 py-2 align-top"><Heading p={p} /></th>)}
                <th className="px-2 py-2">{t('verdict')}</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, i) => (
                <tr key={row.id} className="align-top">
                  <td className="px-2 py-2">{labelInput(row)}</td>
                  {rowParameters.map((p) => (
                    <td key={p.key} className="px-2 py-2">
                      <Cell parameter={p} label={`${row.label} ${p.name}`} entry={row.values[p.key] ?? {}}
                        result={result?.rows[i]?.values[p.key]} onChange={(e) => setValue(row, p.key, e)} />
                    </td>
                  ))}
                  <td className="px-2 py-3"><VerdictBadge verdict={result?.rows[i]?.verdict ?? null} /></td>
                  <td className="px-2 py-3">{removeButton(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rowParameters.length > 0 && (
        <button type="button" className="btn-secondary" disabled={rows.length >= 200} onClick={addRow}>{t('addRow')}</button>
      )}
    </div>
  );
}
