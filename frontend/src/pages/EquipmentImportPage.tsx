import { ChangeEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadCsv } from '../lib/csv';
import { showDate } from '../lib/requests';
import { EQUIPMENT_QUERY_KEYS } from '../lib/equipment';
import { CalibrationBadge } from '../components/EquipmentBadges';
import { ErrorBox } from '../components/ui';

/** Must match IMPORT_COLUMNS in the backend (import.rules.ts). */
const COLUMNS = [
  'equipment_id', 'name', 'category', 'make', 'model', 'serial_number', 'location', 'range_accuracy', 'commissioned_on',
  'calibration_required', 'calibration_interval_months', 'maintenance_interval_months', 'remarks', 'calibration_date',
  'next_due_date', 'result', 'calibration_type', 'calibrated_by', 'certificate_number', 'reference_standard',
  'calibration_remarks',
];

interface Preview {
  sha256: string;
  totals: { rows: number; valid: number; invalid: number; calibrations: number };
  rows: {
    rowNumber: number; equipmentId: string; name: string;
    errors: { column: string; message: string }[];
    calibration: { calibrationDate: string; nextDueDate: string | null; result: string; certificateNumber: string } | null;
    calibrationState: string | null;
  }[];
}

const formOf = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

export function EquipmentImportPage() {
  const { t } = useAuth();
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);

  const preview = useMutation({
    mutationFn: async (f: File) => (await api<{ data: Preview }>('/equipment/import/preview', 'POST', formOf(f))).data,
  });
  const commit = useMutation({
    mutationFn: async () =>
      (await api<{ data: { equipment: number; calibrations: number } }>(
        `/equipment/import?sha256=${preview.data!.sha256}`, 'POST', formOf(file!))).data,
    onSuccess: () => {
      for (const key of EQUIPMENT_QUERY_KEYS) client.invalidateQueries({ queryKey: [key] });
    },
  });

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    preview.reset();
    commit.reset();
    // A copy in memory: editing the file on disk cannot change what was previewed.
    const copy = new File([await selected.arrayBuffer()], selected.name, { type: 'text/csv' });
    setFile(copy);
    preview.mutate(copy);
  };

  const data = preview.data;
  const rows = data ? [...data.rows].sort((a, b) => Number(!a.errors.length) - Number(!b.errors.length)) : [];
  const failure = preview.error ?? commit.error;
  const busy = preview.isPending || commit.isPending;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('importEquipment')}</h1>
        <Link to="/equipment" className="btn-secondary">{t('equipment')}</Link>
      </div>

      <div className="card space-y-3 p-4">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>{t('importHintTemplate')}</li>
          <li>{t('importHintDates')}</li>
          <li>{t('importHintValues')}</li>
          <li>{t('importHintSafe')}</li>
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-secondary" onClick={() => downloadCsv('equipment-import-template.csv', [COLUMNS])}>
            {t('downloadTemplate')}
          </button>
          <label className="text-sm font-medium">
            {t('chooseCsv')}{' '}
            {/* Clearing the value lets the corrected file with the same name be chosen again. */}
            <input type="file" accept=".csv" disabled={busy} className="mt-1 block text-sm"
              onClick={(e) => { e.currentTarget.value = ''; }} onChange={choose} />
          </label>
        </div>
        {file && <p className="font-mono text-sm text-slate-500">{file.name}</p>}
      </div>

      <ErrorBox message={failure ? errorText(failure) : ''} />
      {preview.isPending && <p className="text-slate-500">{t('loading')}</p>}

      {commit.data && (
        <div role="status" className="card border-green-300 bg-green-50 p-4 text-green-800">
          {t('importDone')}: {t('equipment')} {commit.data.equipment}, {t('calibration')} {commit.data.calibrations}.{' '}
          <Link to="/equipment" className="link-btn">{t('open')}</Link>
        </div>
      )}

      {data && !commit.data && (
        <>
          <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <p>
              {t('importRows')}: <b>{data.totals.rows}</b> · {t('importValid')}: <b>{data.totals.valid}</b> ·{' '}
              {t('importInvalid')}: <b className={data.totals.invalid ? 'text-red-700' : ''}>{data.totals.invalid}</b> ·{' '}
              {t('calibration')}: <b>{data.totals.calibrations}</b>
            </p>
            <button className="btn-primary" disabled={busy || data.totals.invalid > 0 || commit.isError}
              onClick={() => commit.mutate()}>
              {t('importNow')} ({data.totals.valid})
            </button>
          </div>
          {data.totals.invalid > 0 && <ErrorBox message={t('importFixErrors')} />}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50">
                <tr>
                  {[t('importRow'), t('equipmentId'), t('name'), t('lastCalibration'), t('nextDueDate'),
                    t('calibrationState'), t('importProblems')].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.rowNumber} className={`border-b align-top ${r.errors.length ? 'bg-red-50' : ''}`}>
                    <td className="px-3 py-2">{r.rowNumber}</td>
                    <td className="px-3 py-2 font-mono">{r.equipmentId || '—'}</td>
                    <td className="px-3 py-2">{r.name || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {r.calibration ? showDate(r.calibration.calibrationDate) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {r.calibration?.nextDueDate ? showDate(r.calibration.nextDueDate) : '—'}
                    </td>
                    <td className="px-3 py-2">{r.calibrationState ? <CalibrationBadge state={r.calibrationState} /> : '—'}</td>
                    <td className="px-3 py-2 text-red-700">
                      {r.errors.map((x) => <div key={x.column}><span className="font-mono">{x.column}</span>: {x.message}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
