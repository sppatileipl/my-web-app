/** CSV upload with a preview, used for the product list and the test standards. */
import { ChangeEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { Key } from '../i18n/translations';
import { ErrorBox } from './ui';

export interface ImportRow {
  rowNumbers: number[]; code: string; action: Action; errors: { column: string; message: string }[];
}
export interface CsvImportConfig<R extends ImportRow> {
  /** API path of the list, for example "/products". */
  endpoint: string;
  title: Key;
  back: { to: string; label: Key };
  templateName: string;
  templateColumns: string[];
  hints: Key[];
  keepLabel: Key;
  updateLabel: Key;
  recordsLabel: Key;
  combinedLabel: Key;
  nameFromCodeLabel: Key;
  /** Preview columns between the row number and the result. */
  columns: { label: Key; mono?: boolean; value: (row: R) => string }[];
  /** Cached lists that are out of date after an import. */
  stale: string[];
}

const SHOWN = 200;

type Mode = 'skip' | 'update';
type Action = 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR';
interface Preview<R> {
  sha256: string;
  mode: Mode;
  totals: {
    fileRows: number; records: number; create: number; update: number; skip: number; invalid: number;
    combined: number; nameFromCode: number;
  };
  rows: R[];
}
const ACTION: Record<Action, { label: Key; style: string }> = {
  CREATE: { label: 'importNew', style: 'bg-emerald-100 text-emerald-800' },
  UPDATE: { label: 'importUpdate', style: 'bg-sky-100 text-sky-800' },
  SKIP: { label: 'importSkip', style: 'bg-slate-200 text-slate-700' },
  ERROR: { label: 'importError', style: 'bg-red-100 text-red-800' },
};
const ORDER: Action[] = ['ERROR', 'UPDATE', 'CREATE', 'SKIP'];

const formOf = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

export function CsvImport<R extends ImportRow>({ config }: { config: CsvImportConfig<R> }) {
  const { t } = useAuth();
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<Mode>('skip');

  const preview = useMutation({
    mutationFn: async (v: { file: File; mode: Mode }) =>
      (await api<{ data: Preview<R> }>(`${config.endpoint}/import/preview?mode=${v.mode}`, 'POST', formOf(v.file))).data,
  });
  const commit = useMutation({
    mutationFn: async () =>
      (await api<{ data: { created: number; updated: number; skipped: number } }>(
        `${config.endpoint}/import?mode=${preview.data!.mode}&sha256=${preview.data!.sha256}`, 'POST', formOf(file!))).data,
    onSuccess: () => {
      // The first name is the list itself; the others are choice lists made from it.
      const [list, ...choices] = config.stale;
      client.invalidateQueries({ queryKey: [list] });
      for (const key of choices) client.removeQueries({ queryKey: [key] });
    },
  });

  const check = (f: File, m: Mode) => {
    preview.reset();
    commit.reset();
    preview.mutate({ file: f, mode: m });
  };
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    // A copy in memory: editing the file on disk cannot change what was previewed.
    const copy = new File([await selected.arrayBuffer()], selected.name, { type: 'text/csv' });
    setFile(copy);
    check(copy, mode);
  };
  const changeMode = (m: Mode) => {
    setMode(m);
    if (file) check(file, m);
  };

  const data = preview.data;
  const rows = data ? [...data.rows].sort((a, b) => ORDER.indexOf(a.action) - ORDER.indexOf(b.action)) : [];
  const changes = data ? data.totals.create + data.totals.update : 0;
  const failure = preview.error ?? commit.error;
  const busy = preview.isPending || commit.isPending;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t(config.title)}</h1>
        <Link to={config.back.to} className="btn-secondary">{t(config.back.label)}</Link>
      </div>

      <div className="card space-y-3 p-4">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          {config.hints.map((key) => <li key={key}>{t(key)}</li>)}
        </ul>
        <fieldset className="space-y-1 text-sm" disabled={busy}>
          <legend className="mb-1 font-medium">{t('productExisting')}</legend>
          {(['skip', 'update'] as const).map((m) => (
            <label key={m} className="flex items-start gap-2">
              <input type="radio" name="import-mode" className="mt-1" checked={mode === m} onChange={() => changeMode(m)} />
              <span>{t(m === 'skip' ? config.keepLabel : config.updateLabel)}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-secondary" onClick={() => downloadCsv(config.templateName, [config.templateColumns])}>
            {t('downloadTemplate')}
          </button>
          <label className="text-sm font-medium">
            {t('chooseCsv')}{' '}
            {/* Clearing the value lets the corrected file with the same name be chosen again. */}
            <input type="file" accept=".csv" disabled={busy} className="mt-1 block text-sm"
              onClick={(e) => { e.currentTarget.value = ''; }} onChange={choose} />
          </label>
        </div>
        {file && <p className="break-all font-mono text-sm text-slate-500">{file.name}</p>}
      </div>

      <ErrorBox message={failure ? errorText(failure) : ''} />
      {busy && <p className="text-slate-500">{t('loading')}</p>}

      {commit.data && (
        <div role="status" className="card border-green-300 bg-green-50 p-4 text-green-800">
          {t('importDone')}: {t('importNew')} {commit.data.created}, {t('importUpdate')} {commit.data.updated},{' '}
          {t('importSkip')} {commit.data.skipped}. <Link to={config.back.to} className="link-btn">{t('open')}</Link>
        </div>
      )}

      {data && !commit.data && (
        <>
          <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="space-y-1">
              <p>
                {t('importRows')}: <b>{data.totals.fileRows}</b> · {t(config.recordsLabel)}: <b>{data.totals.records}</b>
              </p>
              <p>
                {t('importNew')}: <b>{data.totals.create}</b> · {t('importUpdate')}: <b>{data.totals.update}</b> ·{' '}
                {t('importSkip')}: <b>{data.totals.skip}</b> ·{' '}
                {t('importError')}: <b className={data.totals.invalid ? 'text-red-700' : ''}>{data.totals.invalid}</b>
              </p>
              {data.totals.combined > 0 && <p className="text-sm text-slate-600">{t(config.combinedLabel)}: {data.totals.combined}</p>}
              {data.totals.nameFromCode > 0 && <p className="text-sm text-slate-600">{t(config.nameFromCodeLabel)}: {data.totals.nameFromCode}</p>}
            </div>
            <button className="btn-primary" disabled={busy || data.totals.invalid > 0 || !changes || commit.isError}
              onClick={() => commit.mutate()}>
              {t('importNow')} ({changes})
            </button>
          </div>
          {data.totals.invalid > 0 && <ErrorBox message={t('importFixErrors')} />}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50">
                <tr>
                  {[t('importRow'), ...config.columns.map((c) => t(c.label)), t('status'), t('importProblems')]
                    .map((h, i) => <th key={i} className="px-3 py-2">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, SHOWN).map((r) => (
                  <tr key={r.rowNumbers[0]} className={`border-b align-top ${r.errors.length ? 'bg-red-50' : ''}`}>
                    <td className="px-3 py-2">{r.rowNumbers.join(', ')}</td>
                    {config.columns.map((c) => (
                      <td key={c.label} className={`px-3 py-2 ${c.mono ? 'font-mono' : ''}`}>{c.value(r) || '—'}</td>
                    ))}
                    <td className="px-3 py-2">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${ACTION[r.action].style}`}>
                        {t(ACTION[r.action].label)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-red-700">
                      {r.errors.map((x, i) => <div key={i}><span className="font-mono">{x.column}</span>: {x.message}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > SHOWN && <p className="px-3 py-2 text-sm text-slate-500">{t('productPreviewLimit')} ({SHOWN} / {rows.length})</p>}
          </div>
        </>
      )}
    </div>
  );
}
