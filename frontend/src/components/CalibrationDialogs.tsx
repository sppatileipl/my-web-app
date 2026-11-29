import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { filesForm } from '../lib/requests';
import { CAL_TYPE_LABEL, CERTIFICATE_ACCEPT, RESULT_LABEL, todayInput } from '../lib/equipment';
import { EquipmentSelect } from './EquipmentSelect';
import { ErrorBox, Field, Modal } from './ui';

/** Records a calibration and, when chosen, uploads its certificate. */
export function CalibrationDialog({ equipmentId, onClose, onDone }: {
  equipmentId?: number; onClose: () => void; onDone: () => void;
}) {
  const { t } = useAuth();
  const [chosen, setChosen] = useState(equipmentId ? String(equipmentId) : '');
  const [form, setForm] = useState({
    calibrationDate: todayInput(), nextDueDate: '', result: 'PASS', calibrationType: 'EXTERNAL',
    agency: '', certificateNumber: '', referenceStandard: '', remarks: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [uploadFailed, setUploadFailed] = useState('');
  // Set once the record exists, so a retry can never create it twice.
  const saved = useRef(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const failed = form.result === 'FAIL';

  const run = useMutation({
    mutationFn: async () => {
      const r = await api<{ data: { id: number } }>(`/equipment/${chosen}/calibrations`, 'POST', {
        ...form,
        nextDueDate: failed ? null : form.nextDueDate || null,
        referenceStandard: form.referenceStandard || null,
        remarks: form.remarks || null,
      });
      saved.current = true;
      if (!file) return '';
      try {
        await api(`/equipment/${chosen}/calibrations/${r.data.id}/certificate`, 'POST', filesForm([file]));
        return '';
      } catch (e) {
        return errorText(e);
      }
    },
    onSuccess: (uploadError) => (uploadError ? setUploadFailed(uploadError) : onDone()),
  });

  const close = () => (saved.current ? onDone() : onClose());
  return (
    <Modal title={t('addCalibration')} onClose={close}>
      {uploadFailed ? (
        <div className="space-y-3">
          <ErrorBox message={`${t('calibrationSavedUploadFailed')} ${uploadFailed}`} />
          <div className="flex justify-end"><button type="button" className="btn-primary" onClick={onDone}>{t('close')}</button></div>
        </div>
      ) : (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
          <div className="sm:col-span-2"><ErrorBox message={run.error ? errorText(run.error) : ''} /></div>
          {!equipmentId && <div className="sm:col-span-2"><EquipmentSelect value={chosen} onChange={setChosen} /></div>}
          <Field label={t('calibrationDate')}>
            <input className="input" type="date" required max={todayInput()} value={form.calibrationDate} onChange={set('calibrationDate')} />
          </Field>
          <Field label={t('result')}>
            <select className="input" value={form.result} onChange={set('result')}>
              {Object.entries(RESULT_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
            </select>
          </Field>
          {!failed && (
            <Field label={t('nextDueDate')} hint={t('nextDueHint')}>
              <input className="input" type="date" min={form.calibrationDate} value={form.nextDueDate} onChange={set('nextDueDate')} />
            </Field>
          )}
          <Field label={t('calibrationType')}>
            <select className="input" value={form.calibrationType} onChange={set('calibrationType')}>
              {Object.entries(CAL_TYPE_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
            </select>
          </Field>
          <Field label={t('agency')}><input className="input" required minLength={2} maxLength={160} value={form.agency} onChange={set('agency')} /></Field>
          <Field label={t('certificateNumber')}><input className="input" required maxLength={100} value={form.certificateNumber} onChange={set('certificateNumber')} /></Field>
          <div className="sm:col-span-2">
            <Field label={t('referenceStandard')}><input className="input" maxLength={200} value={form.referenceStandard} onChange={set('referenceStandard')} /></Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={t('remarks')}>
              <textarea className="input" rows={3} maxLength={1000} required={form.result !== 'PASS'} value={form.remarks} onChange={set('remarks')} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={t('certificateFile')} hint={t('certificateRules')}>
              <input className="input" type="file" accept={CERTIFICATE_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={close}>{t('cancel')}</button>
            <button className="btn-primary" disabled={run.isPending || saved.current}>{t('save')}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
