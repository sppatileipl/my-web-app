import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Key } from '../i18n/translations';
import { Maintenance, MaintenanceAction, MNT_TYPE_LABEL, todayInput } from '../lib/equipment';
import { EquipmentSelect } from './EquipmentSelect';
import { ErrorBox, Field, Modal } from './ui';

/** Schedules new maintenance, or edits a record that has not started. */
export function ScheduleDialog({ equipmentId, record, onClose, onDone }: {
  equipmentId?: number; record?: Maintenance; onClose: () => void; onDone: () => void;
}) {
  const { t } = useAuth();
  const [chosen, setChosen] = useState(equipmentId ? String(equipmentId) : '');
  const [form, setForm] = useState({
    maintenanceType: record?.maintenanceType ?? 'PREVENTIVE',
    scheduledDate: record?.scheduledDate ?? todayInput(),
    description: record?.description ?? '',
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const run = useMutation({
    mutationFn: () => api(
      `/equipment/${chosen}/maintenance${record ? `/${record.id}` : ''}`,
      record ? 'PUT' : 'POST',
      record ? { ...form, version: record.version } : form,
    ),
    onSuccess: onDone,
  });
  return (
    <Modal title={t(record ? 'editMaintenance' : 'scheduleMaintenance')} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <ErrorBox message={run.error ? errorText(run.error) : ''} />
        {!equipmentId && <EquipmentSelect value={chosen} onChange={setChosen} />}
        <Field label={t('maintenanceType')}>
          <select className="input" value={form.maintenanceType} onChange={set('maintenanceType')}>
            {Object.entries(MNT_TYPE_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
          </select>
        </Field>
        <Field label={t('scheduledDate')}><input className="input" type="date" required value={form.scheduledDate} onChange={set('scheduledDate')} /></Field>
        <Field label={t('workDescription')}>
          <textarea className="input" rows={3} required minLength={3} maxLength={1000} value={form.description} onChange={set('description')} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('close')}</button>
          <button className="btn-primary" disabled={run.isPending}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}

export const MNT_ACTION_LABEL: Record<MaintenanceAction, Key> = {
  start: 'startWork', complete: 'completeWork', cancel: 'cancelWork',
};

export function MaintenanceActionDialog({ equipmentId, equipmentStatus, record, action, onClose, onDone }: {
  equipmentId: number; equipmentStatus: string; record: Maintenance; action: MaintenanceAction;
  onClose: () => void; onDone: () => void;
}) {
  const { t } = useAuth();
  const [form, setForm] = useState({
    startedOn: record.startedOn ?? todayInput(), completedOn: todayInput(), actionTaken: '', performedByName: '',
    cost: '', nextDueDate: '', reason: '',
    statusAfter: (record.status === 'IN_PROGRESS' ? record.equipmentStatusBefore : equipmentStatus) === 'OUT_OF_SERVICE'
      ? 'OUT_OF_SERVICE' : 'ACTIVE',
  });
  const [recalibrate, setRecalibrate] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const payload = () => {
    const base = { action, version: record.version };
    if (action === 'start') return { ...base, startedOn: form.startedOn };
    if (action === 'cancel') return { ...base, reason: form.reason };
    return {
      ...base, startedOn: form.startedOn, completedOn: form.completedOn, actionTaken: form.actionTaken,
      performedByName: form.performedByName, cost: form.cost ? Number(form.cost) : null,
      nextDueDate: record.maintenanceType === 'PREVENTIVE' ? form.nextDueDate || null : null,
      recalibrationRequired: recalibrate, statusAfter: form.statusAfter,
    };
  };
  const run = useMutation({
    mutationFn: () => api(`/equipment/${equipmentId}/maintenance/${record.id}/actions`, 'POST', payload()),
    onSuccess: onDone,
  });
  const date = (k: 'startedOn' | 'completedOn', disabled = false) => (
    <Field label={t(k)}>
      <input className="input" type="date" required max={todayInput()} min={k === 'completedOn' ? form.startedOn : undefined}
        disabled={disabled} value={form[k]} onChange={set(k)} />
    </Field>
  );

  return (
    <Modal title={t(MNT_ACTION_LABEL[action])} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <ErrorBox message={run.error ? errorText(run.error) : ''} />
        <p className="break-words text-sm text-slate-600">{record.description}</p>
        {action === 'start' && date('startedOn')}
        {action === 'cancel' && (
          <Field label={t('reason')}><textarea className="input" rows={3} required minLength={3} maxLength={500} value={form.reason} onChange={set('reason')} /></Field>
        )}
        {action === 'complete' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {date('startedOn', !!record.startedOn)}
              {date('completedOn')}
            </div>
            <Field label={t('actionTaken')}><textarea className="input" rows={3} required minLength={3} maxLength={2000} value={form.actionTaken} onChange={set('actionTaken')} /></Field>
            <Field label={t('performedBy')}><input className="input" required minLength={2} maxLength={160} value={form.performedByName} onChange={set('performedByName')} /></Field>
            <Field label={t('cost')}><input className="input" type="number" min={0} max={9999999999} step="0.01" value={form.cost} onChange={set('cost')} /></Field>
            {record.maintenanceType === 'PREVENTIVE' && (
              <Field label={t('nextDueDate')}><input className="input" type="date" min={form.completedOn} value={form.nextDueDate} onChange={set('nextDueDate')} /></Field>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input className="mt-1" type="checkbox" checked={recalibrate} onChange={(e) => setRecalibrate(e.target.checked)} />
              {t('recalibrationFlag')}
            </label>
            <Field label={t('statusAfter')}>
              <select className="input" value={form.statusAfter} onChange={set('statusAfter')}>
                <option value="ACTIVE">{t('equipmentActive')}</option>
                <option value="OUT_OF_SERVICE">{t('equipmentOutOfService')}</option>
              </select>
            </Field>
          </>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('close')}</button>
          <button className={action === 'cancel' ? 'btn-danger' : 'btn-primary'} disabled={run.isPending}>{t('confirm')}</button>
        </div>
      </form>
    </Modal>
  );
}
