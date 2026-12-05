/** Revision history of a report, and a new revision: uploaded files, or a generated PDF for digital reports. */
import { FormEvent, useRef, useState } from 'react';
import { useFileViewer } from './FileViewer';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDateTime } from '../lib/requests';
import { ReportDetail } from '../lib/reports';
import { ErrorBox, Field } from './ui';

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg';
const MAX_FILES = 10;

export function ReportRevisions({ report, onChanged }: { report: ReportDetail; onChanged: () => Promise<unknown> }) {
  const { t } = useAuth();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const next = report.currentVersion + 1;

  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('changeNote', note.trim());
      form.append('version', String(report.version));
      for (const f of files) form.append('files', f);
      return api(`/reports/${report.id}/versions`, 'POST', form);
    },
    onSuccess: async () => {
      setFiles([]);
      setNote('');
      if (input.current) input.current.value = '';
      await onChanged();
    },
  });
  const generate = useMutation({
    mutationFn: () => api(`/reports/${report.id}/generate`, 'POST', { changeNote: note.trim(), version: report.version }),
    onSuccess: async () => {
      setNote('');
      await onChanged();
    },
    // A refused generation usually means the report or a job changed meanwhile.
    onError: () => { onChanged(); },
  });
  const viewer = useFileViewer();
  const preview = useMutation({
    mutationFn: () => viewer.open(`/reports/${report.id}/preview`, `${report.reportNumber}-preview.pdf`),
  });
  const download = useMutation({
    mutationFn: (f: { id: number; name: string }) => viewer.open(`/reports/${report.id}/files/${f.id}`, f.name),
  });
  const failure = upload.error ?? generate.error ?? preview.error ?? download.error;
  const busy = generate.isPending || preview.isPending;
  const digital = report.source === 'DIGITAL';

  return (
    <div className="card space-y-3 p-5">
      <h2 className="text-lg font-semibold">{t('reportFiles')}</h2>
      {!report.revisions.length && <p className="text-sm text-slate-500">{t(digital ? 'noPdfYet' : 'noReportFile')}</p>}
      {report.pdfOutdated && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">{t('pdfOutdated')}</p>
      )}
      {report.revisions.map((v) => (
        <div key={v.id} className="space-y-1 border-t border-slate-100 pt-2 text-sm">
          <p>
            <strong>{t('revision')} {v.versionNo}</strong>
            {v.versionNo === report.currentVersion && (
              <span className="ml-2 rounded-full bg-emerald-100 px-2 text-xs text-emerald-800">{t('latest')}</span>
            )}
            <span className="text-slate-500"> · {v.uploadedBy} · {showDateTime(v.createdAt)}</span>
          </p>
          <p>{v.changeNote}</p>
          {v.files.map((f) => (
            <p key={f.id}>
              <button type="button" className="link-btn break-all" onClick={() => download.mutate(f)}>{f.name}</button>
              <span className="text-slate-500" title={`SHA-256: ${f.sha256}`}> · {Math.ceil(f.sizeBytes / 1024)} KB</span>
            </p>
          ))}
        </div>
      ))}
      {report.actions.upload && (
        <form className="space-y-2 border-t border-slate-200 pt-3" onSubmit={(e: FormEvent) => { e.preventDefault(); upload.mutate(); }}>
          <p className="text-sm font-medium">{t('uploadRevision')} {next}</p>
          <p className="text-xs text-slate-500">{t('reportFilesHint')}</p>
          <input ref={input} type="file" multiple required accept={ACCEPT} aria-label={t('reportFiles')}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []) as File[])} />
          <Field label={t('changeNote')}>
            <input className="input" maxLength={500} required={next > 1} minLength={next > 1 ? 3 : 0} value={note}
              onChange={(e) => setNote(e.target.value)} />
          </Field>
          {files.length > MAX_FILES && <ErrorBox message={t('tooManyReportFiles')} />}
          <button className="btn-primary" disabled={!files.length || files.length > MAX_FILES || upload.isPending}>
            {t('upload')}
          </button>
        </form>
      )}
      {report.actions.generate && (
        <form className="space-y-2 border-t border-slate-200 pt-3"
          onSubmit={(e: FormEvent) => { e.preventDefault(); generate.mutate(); }}>
          <p className="text-sm font-medium">{t('generatePdf')} · {t('revision')} {next}</p>
          <p className="text-xs text-slate-500">{t('generateHint')}</p>
          <Field label={t('changeNote')}>
            <input className="input" maxLength={500} required={next > 1} minLength={next > 1 ? 3 : 0} value={note}
              onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => { generate.reset(); preview.mutate(); }}>
              {t('previewPdf')}
            </button>
            <button className="btn-primary" disabled={busy}>{t('generatePdf')}</button>
          </div>
          {busy && <p role="status" className="text-sm text-slate-500">{t('makingPdf')}</p>}
        </form>
      )}
      <ErrorBox message={failure ? errorText(failure) : ''} />
    </div>
  );
}
