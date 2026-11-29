import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Key } from '../i18n/translations';
import { Equipment, todayInput } from '../lib/equipment';
import { ErrorBox, Field, Modal } from './ui';

const valuesOf = (e?: Equipment) => ({
  equipmentCode: e?.equipmentCode ?? '', name: e?.name ?? '', category: e?.category ?? '', make: e?.make ?? '',
  model: e?.model ?? '', serialNumber: e?.serialNumber ?? '', location: e?.location ?? '',
  rangeAccuracy: e?.rangeAccuracy ?? '', commissionedOn: e?.commissionedOn ?? '', remarks: e?.remarks ?? '',
  calibrationRequired: e?.calibrationRequired ?? true,
  calibrationIntervalMonths: e ? String(e.calibrationIntervalMonths ?? '') : '12',
  maintenanceIntervalMonths: String(e?.maintenanceIntervalMonths ?? ''),
});
type Values = ReturnType<typeof valuesOf>;
type TextKey = Exclude<keyof Values, 'calibrationRequired'>;

const body = (v: Values) => {
  const { equipmentCode: _code, ...rest } = v;
  return {
    ...rest,
    category: v.category || null, rangeAccuracy: v.rangeAccuracy || null, remarks: v.remarks || null,
    commissionedOn: v.commissionedOn || null,
    calibrationIntervalMonths: v.calibrationIntervalMonths ? Number(v.calibrationIntervalMonths) : null,
    maintenanceIntervalMonths: v.maintenanceIntervalMonths ? Number(v.maintenanceIntervalMonths) : null,
  };
};

const REQUIRED: [TextKey, Key, number, number][] = [
  ['name', 'name', 2, 160], ['make', 'make', 1, 100], ['model', 'modelName', 1, 100],
  ['serialNumber', 'serialNumber', 1, 100], ['location', 'location', 2, 120],
];

export function EquipmentForm({ equipment, onClose, onSaved }: {
  equipment?: Equipment; onClose: () => void; onSaved: (id: number) => void;
}) {
  const { t } = useAuth();
  const [values, setValues] = useState(() => valuesOf(equipment));
  const set = (k: TextKey) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => api<{ data: { id: number } }>(
      equipment ? `/equipment/${equipment.id}` : '/equipment',
      equipment ? 'PUT' : 'POST',
      equipment ? { ...body(values), version: equipment.version } : { ...body(values), equipmentCode: values.equipmentCode },
    ),
    onSuccess: (r) => onSaved(r.data.id),
  });

  return (
    <Modal title={t(equipment ? 'editEquipment' : 'newEquipment')} onClose={onClose}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="sm:col-span-2"><ErrorBox message={save.error ? errorText(save.error) : ''} /></div>
        {!equipment && (
          <div className="sm:col-span-2">
            <Field label={t('equipmentId')} hint={t('equipmentIdHint')}>
              <input className="input font-mono uppercase" required minLength={2} maxLength={30}
                pattern="[A-Za-z0-9][A-Za-z0-9._\-]{1,29}" value={values.equipmentCode} onChange={set('equipmentCode')} />
            </Field>
          </div>
        )}
        {REQUIRED.map(([key, label, min, max]) => (
          <Field key={key} label={t(label)}>
            <input className="input" required minLength={min} maxLength={max} value={values[key]} onChange={set(key)} />
          </Field>
        ))}
        <Field label={t('category')}><input className="input" maxLength={80} value={values.category} onChange={set('category')} /></Field>
        <Field label={t('rangeAccuracy')}><input className="input" maxLength={300} value={values.rangeAccuracy} onChange={set('rangeAccuracy')} /></Field>
        <Field label={t('commissionedOn')}>
          <input className="input" type="date" max={todayInput()} value={values.commissionedOn} onChange={set('commissionedOn')} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={values.calibrationRequired}
            onChange={(e) => setValues((v) => ({ ...v, calibrationRequired: e.target.checked }))} />
          {t('calibrationRequired')}
        </label>
        <Field label={t('calIntervalMonths')}>
          <input className="input" type="number" min={1} max={120} step={1} required={values.calibrationRequired}
            value={values.calibrationIntervalMonths} onChange={set('calibrationIntervalMonths')} />
        </Field>
        <Field label={t('mntIntervalMonths')}>
          <input className="input" type="number" min={1} max={120} step={1}
            value={values.maintenanceIntervalMonths} onChange={set('maintenanceIntervalMonths')} />
        </Field>
        <div className="sm:col-span-2">
          <Field label={t('remarks')}><textarea className="input" rows={3} maxLength={1000} value={values.remarks} onChange={set('remarks')} /></Field>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button className="btn-primary" disabled={save.isPending}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}
