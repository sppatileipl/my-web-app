import { useState } from 'react';
import { useFileViewer } from '../components/FileViewer';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { EquipmentUsage } from '../components/EquipmentUsage';
import { Key } from '../i18n/translations';
import { filesForm, showDate, showDateTime } from '../lib/requests';
import {
  BLOCK_LABEL, Calibration, CAL_TYPE_LABEL, CERTIFICATE_ACCEPT, EquipmentDetail, EQUIPMENT_EVENT_LABEL,
  EQUIPMENT_QUERY_KEYS, EQUIPMENT_STATUS_LABEL, Maintenance, MaintenanceAction, MNT_TYPE_LABEL, RESULT_LABEL,
} from '../lib/equipment';
import { CalibrationBadge, EquipmentStatusBadge, MaintenanceBadge } from '../components/EquipmentBadges';
import { EquipmentForm } from '../components/EquipmentForm';
import { CalibrationDialog } from '../components/CalibrationDialogs';
import { MaintenanceActionDialog, MNT_ACTION_LABEL, ScheduleDialog } from '../components/MaintenanceDialogs';
import { ErrorBox, Field, Modal } from '../components/ui';

/** Target of the equipment QR code. */
export function EquipmentCodePage() {
  const { t } = useAuth();
  const { code } = useParams();
  const query = useQuery({
    queryKey: ['equipment-code', code], staleTime: 0,
    queryFn: () => api<{ data: { id: number } }>(`/equipment/by-code/${encodeURIComponent(code!)}`).then((r) => r.data),
  });
  if (query.data) return <Navigate to={`/equipment/${query.data.id}`} replace />;
  if (query.error) {
    return <div className="space-y-3"><ErrorBox message={errorText(query.error)} /><Link to="/equipment" className="link-btn">← {t('back')}</Link></div>;
  }
  return <p>{t('loading')}</p>;
}

/** Dialogs keep the record and version they were opened with, so stale edits are refused. */
type Dialog =
  | { kind: 'edit'; equipment: EquipmentDetail }
  | { kind: 'status'; status: string; version: number }
  | { kind: 'delete'; version: number }
  | { kind: 'calibration' }
  | { kind: 'void'; record: Calibration }
  | { kind: 'schedule'; record?: Maintenance }
  | { kind: 'work'; record: Maintenance; action: MaintenanceAction; equipmentStatus: string }
  | null;

const STATUS_BUTTON: Record<string, Key> = {
  ACTIVE: 'activateEquipment', OUT_OF_SERVICE: 'takeOutOfService', RETIRED: 'retireEquipment',
};

export function EquipmentDetailPage() {
  const viewer = useFileViewer();
  const { t } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);

  const query = useQuery({
    queryKey: ['equipment-detail', id], staleTime: 0, refetchOnMount: 'always',
    queryFn: () => api<{ data: EquipmentDetail }>(`/equipment/${id}`).then((r) => r.data),
  });
  const refresh = () => { for (const key of EQUIPMENT_QUERY_KEYS) client.invalidateQueries({ queryKey: [key] }); };
  const closeAndRefresh = () => { setDialog(null); refresh(); };
  const task = useMutation({ mutationFn: (run: () => Promise<unknown>) => run(), onSettled: refresh });

  if (!query.data) return query.error ? <ErrorBox message={errorText(query.error)} /> : <p>{t('loading')}</p>;
  const e = query.data;
  const failure = task.error ?? query.error;
  const blocked = e.blockReasons.length > 0;

  const facts: [Key, string | number | null][] = [
    ['category', e.category], ['make', e.make], ['modelName', e.model], ['serialNumber', e.serialNumber],
    ['location', e.location], ['rangeAccuracy', e.rangeAccuracy],
    ['commissionedOn', e.commissionedOn && showDate(e.commissionedOn)],
    ['calIntervalMonths', e.calibrationRequired ? e.calibrationIntervalMonths : t('calNotRequired')],
    ['mntIntervalMonths', e.maintenanceIntervalMonths],
    ['lastCalibration', e.lastCalibrationDate && showDate(e.lastCalibrationDate)],
    ['nextDueDate', e.calibrationDueDate && showDate(e.calibrationDueDate)],
    ['maintenanceDue', e.maintenanceDueDate && showDate(e.maintenanceDueDate)],
    ['remarks', e.remarks],
  ];

  return (
    <div className="space-y-4">
      <Link to="/equipment" className="link-btn">← {t('back')}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title"><span className="font-mono">{e.equipmentCode}</span> · {e.name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <EquipmentStatusBadge status={e.status} /><CalibrationBadge state={e.calibrationState} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {e.allowed.edit && <button className="btn-secondary" onClick={() => setDialog({ kind: 'edit', equipment: e })}>{t('edit')}</button>}
          {e.allowed.statusTargets.map((s) => (
            <button key={s} className={s === 'RETIRED' ? 'btn-danger' : 'btn-secondary'}
              onClick={() => setDialog({ kind: 'status', status: s, version: e.version })}>{t(STATUS_BUTTON[s])}</button>
          ))}
          {e.allowed.delete && <button className="btn-secondary" onClick={() => setDialog({ kind: 'delete', version: e.version })}>{t('delete')}</button>}
        </div>
      </div>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <div role="status" className={`rounded-md border px-3 py-2 text-sm ${blocked ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
        <strong>{t('availability')}: {t(blocked ? 'blockedForTests' : 'availableForTests')}</strong>
        {blocked && ` — ${e.blockReasons.map((r) => t(BLOCK_LABEL[r])).join(', ')}`}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <section className="card p-6">
            <h2 className="mb-3 font-semibold">{t('details')}</h2>
            <dl className="grid gap-3 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label}><dt className="text-xs font-semibold uppercase text-slate-500">{t(label)}</dt><dd className="break-words text-sm">{value ?? '—'}</dd></div>
              ))}
            </dl>
          </section>

          <section className="card space-y-3 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{t('calibrationRecords')}</h2>
              {e.allowed.calibrate && <button className="btn-primary" onClick={() => setDialog({ kind: 'calibration' })}>{t('addCalibration')}</button>}
            </div>
            {!e.calibrations.length && <p className="text-sm text-slate-500">{t('noRecords')}</p>}
            <ul className="divide-y divide-slate-100">
              {e.calibrations.map((c) => (
                <li key={c.id} className={`space-y-1 py-3 text-sm ${c.voided ? 'text-slate-400' : ''}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {showDate(c.calibrationDate)} · {t(RESULT_LABEL[c.result])}
                      {c.nextDueDate && ` · ${t('nextDueDate')}: ${showDate(c.nextDueDate)}`}
                    </span>
                    {c.voided && <span className="rounded bg-slate-200 px-2 py-0.5 text-xs text-slate-700">{t('voided')}</span>}
                  </div>
                  <div className="break-words">{c.certificateNumber} · {c.agency} · {t(CAL_TYPE_LABEL[c.calibrationType])}</div>
                  {c.referenceStandard && <div className="break-words">{t('referenceStandard')}: {c.referenceStandard}</div>}
                  {c.remarks && <div className="break-words">{t('remarks')}: {c.remarks}</div>}
                  <div className="text-xs text-slate-500">{t('recordedBy')}: {c.recordedBy} · {showDateTime(c.createdAt)}</div>
                  {c.voided && <div className="break-words text-xs">{c.voided.by} · {showDateTime(c.voided.at)} · {c.voided.reason}</div>}
                  <div className="flex flex-wrap items-center gap-3">
                    {c.certificate && (
                      <button className="link-btn break-all"
                        onClick={() => task.mutate(() => viewer.open(`/equipment/${e.id}/calibrations/${c.id}/certificate`, c.certificate!.name))}>
                        {t('open')}: {c.certificate.name}
                      </button>
                    )}
                    {!c.certificate && !c.voided && e.allowed.calibrate && (
                      <label className="link-btn cursor-pointer">
                        {t('uploadCertificate')}
                        <input type="file" className="sr-only" accept={CERTIFICATE_ACCEPT}
                          onChange={(ev) => {
                            const file = ev.target.files?.[0];
                            ev.target.value = '';
                            if (file && window.confirm(`${t('uploadCertificate')}: ${file.name}\n${t('certificateRules')}`)) {
                              task.mutate(() => api(`/equipment/${e.id}/calibrations/${c.id}/certificate`, 'POST', filesForm([file])));
                            }
                          }} />
                      </label>
                    )}
                    {!c.voided && e.allowed.voidCalibration && (
                      <button className="link-btn !text-red-700" onClick={() => setDialog({ kind: 'void', record: c })}>{t('voidRecord')}</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="card space-y-3 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{t('maintenanceRecords')}</h2>
              {e.allowed.maintain && <button className="btn-primary" onClick={() => setDialog({ kind: 'schedule' })}>{t('scheduleMaintenance')}</button>}
            </div>
            {!e.maintenance.length && <p className="text-sm text-slate-500">{t('noRecords')}</p>}
            <ul className="divide-y divide-slate-100">
              {e.maintenance.map((m) => (
                <li key={m.id} className="space-y-1 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{showDate(m.scheduledDate)} · {t(MNT_TYPE_LABEL[m.maintenanceType])}</span>
                    <MaintenanceBadge status={m.status} />
                  </div>
                  <div className="break-words">{m.description}</div>
                  {m.startedOn && <div>{t('startedOn')}: {showDate(m.startedOn)}{m.completedOn && ` · ${t('completedOn')}: ${showDate(m.completedOn)}`}</div>}
                  {m.actionTaken && <div className="break-words">{t('actionTaken')}: {m.actionTaken}</div>}
                  {m.performedByName && <div className="break-words">{t('performedBy')}: {m.performedByName}{m.cost !== null && ` · ${t('cost')}: ${m.cost.toFixed(2)}`}</div>}
                  {m.nextDueDate && <div>{t('nextDueDate')}: {showDate(m.nextDueDate)}</div>}
                  {m.recalibrationRequired && <div className="text-amber-800">{t('recalibrationFlag')}</div>}
                  {m.cancelReason && <div className="break-words">{t('reason')}: {m.cancelReason}</div>}
                  <div className="flex flex-wrap gap-3">
                    {m.status === 'SCHEDULED' && !!m.actions.length && (
                      <button className="link-btn" onClick={() => setDialog({ kind: 'schedule', record: m })}>{t('editMaintenance')}</button>
                    )}
                    {m.actions.map((a) => (
                      <button key={a} className={`link-btn ${a === 'cancel' ? '!text-red-700' : ''}`}
                        onClick={() => setDialog({ kind: 'work', record: m, action: a, equipmentStatus: e.status })}>{t(MNT_ACTION_LABEL[a])}</button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <EquipmentUsage equipmentId={e.id} />

          <section className="card p-6">
            <h2 className="mb-3 font-semibold">{t('equipmentHistory')}</h2>
            <ol className="space-y-4 border-l-2 border-slate-200 pl-4">
              {e.events.map((ev) => (
                <li key={ev.id} className="text-sm">
                  <div className="font-medium">{EQUIPMENT_EVENT_LABEL[ev.eventType] ? t(EQUIPMENT_EVENT_LABEL[ev.eventType]) : ev.eventType}</div>
                  <div className="text-xs text-slate-500">{ev.userName} · {showDateTime(ev.createdAt)}</div>
                  {ev.fromStatus && <div>{t(EQUIPMENT_STATUS_LABEL[ev.fromStatus])} → {t(EQUIPMENT_STATUS_LABEL[ev.toStatus])}</div>}
                  {ev.details && <div className="break-words">{ev.details}</div>}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <QrLabel equipment={e} />
      </div>

      {dialog?.kind === 'edit' && <EquipmentForm equipment={dialog.equipment} onClose={closeAndRefresh} onSaved={closeAndRefresh} />}
      {dialog?.kind === 'status' && (
        <ReasonDialog title={t(STATUS_BUTTON[dialog.status])} warning={dialog.status === 'RETIRED' ? t('retireWarning') : ''}
          danger={dialog.status === 'RETIRED'} onClose={closeAndRefresh} onDone={closeAndRefresh}
          run={(reason) => api(`/equipment/${e.id}/status`, 'POST', { status: dialog.status, reason, version: dialog.version })} />
      )}
      {dialog?.kind === 'delete' && (
        <ReasonDialog title={t('delete')} danger onClose={closeAndRefresh}
          run={(reason) => api(`/equipment/${e.id}`, 'DELETE', { reason, version: dialog.version })}
          onDone={() => {
            // Do not refetch the deleted record.
            client.removeQueries({ queryKey: ['equipment-detail', id] });
            for (const key of ['equipment', 'equipment-alerts']) client.invalidateQueries({ queryKey: [key] });
            navigate('/equipment', { replace: true });
          }} />
      )}
      {dialog?.kind === 'void' && (
        <ReasonDialog title={`${t('voidRecord')}: ${dialog.record.certificateNumber}`} warning={t('voidWarning')} danger
          onClose={closeAndRefresh} onDone={closeAndRefresh}
          run={(reason) => api(`/equipment/${e.id}/calibrations/${dialog.record.id}/void`, 'POST', { reason })} />
      )}
      {dialog?.kind === 'calibration' && <CalibrationDialog equipmentId={e.id} onClose={closeAndRefresh} onDone={closeAndRefresh} />}
      {dialog?.kind === 'schedule' && (
        <ScheduleDialog equipmentId={e.id} record={dialog.record} onClose={closeAndRefresh} onDone={closeAndRefresh} />
      )}
      {dialog?.kind === 'work' && (
        <MaintenanceActionDialog equipmentId={e.id} equipmentStatus={dialog.equipmentStatus} record={dialog.record}
          action={dialog.action} onClose={closeAndRefresh} onDone={closeAndRefresh} />
      )}
    </div>
  );
}

function ReasonDialog({ title, warning, danger, run, onClose, onDone }: {
  title: string; warning?: string; danger?: boolean; run: (reason: string) => Promise<unknown>;
  onClose: () => void; onDone: () => void;
}) {
  const { t } = useAuth();
  const [reason, setReason] = useState('');
  const submit = useMutation({ mutationFn: () => run(reason), onSuccess: onDone });
  return (
    <Modal title={title} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
        <ErrorBox message={submit.error ? errorText(submit.error) : ''} />
        {warning && <p className="text-sm text-amber-800">{warning}</p>}
        <Field label={t('reason')}><textarea className="input" rows={3} required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('close')}</button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} disabled={submit.isPending}>{t('confirm')}</button>
        </div>
      </form>
    </Modal>
  );
}

function QrLabel({ equipment }: { equipment: EquipmentDetail }) {
  const { t } = useAuth();
  const qr = useQuery({
    queryKey: ['equipment-qr', equipment.id],
    queryFn: () => api<{ data: { text: string; dataUrl: string } }>(`/equipment/${equipment.id}/qr`).then((r) => r.data),
  });
  const print = () => {
    document.body.classList.add('printing-label');
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-label'), { once: true });
    window.print();
  };
  return (
    <section className="card h-fit space-y-3 p-6">
      <h2 className="font-semibold">{t('qrLabel')}</h2>
      <ErrorBox message={qr.error ? errorText(qr.error) : ''} />
      {qr.data && (
        <>
          <div id="print-label" className="mx-auto w-56 rounded border border-slate-300 bg-white p-2 text-center text-black">
            <img src={qr.data.dataUrl} alt={`QR ${equipment.equipmentCode}`} className="mx-auto w-full" />
            <div className="font-mono text-base font-bold">{equipment.equipmentCode}</div>
            <div className="break-words text-xs">{equipment.name}</div>
            <div className="break-words text-xs">{equipment.serialNumber}</div>
          </div>
          <button className="btn-secondary w-full" onClick={print}>{t('printLabel')}</button>
          <p className="break-all text-xs text-slate-500">{qr.data.text}</p>
        </>
      )}
    </section>
  );
}
