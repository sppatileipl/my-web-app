import { useAuth } from '../lib/auth';
import { CONDITION_LABEL, fromIndiaInput, Sample, toIndiaInput } from '../lib/samples';
import { Field } from './ui';

export interface SampleValues {
  description: string; quantity: string; unit: string; batchNumber: string; serialNumbers: string;
  condition: string; conditionNotes: string; receivedAt: string; receivedFrom: string;
}

export const sampleValues = (s?: Sample, defaults?: Partial<SampleValues>): SampleValues => ({
  description: s?.description ?? '', quantity: String(s?.quantity ?? 1), unit: s?.unit ?? 'Nos',
  batchNumber: s?.batchNumber ?? '', serialNumbers: s?.serialNumbers ?? '', condition: s?.condition ?? 'GOOD',
  conditionNotes: s?.conditionNotes ?? '', receivedAt: toIndiaInput(s?.receivedAt), receivedFrom: s?.receivedFrom ?? '',
  ...defaults,
});

export const sampleBody = (v: SampleValues) => ({
  description: v.description, quantity: Number(v.quantity), unit: v.unit,
  batchNumber: v.batchNumber.trim() || null, serialNumbers: v.serialNumbers.trim() || null,
  condition: v.condition, conditionNotes: v.conditionNotes.trim() || null,
  receivedAt: fromIndiaInput(v.receivedAt), receivedFrom: v.receivedFrom,
});

/** Inputs shared by registration and correction. */
export function SampleFields({ values, onChange }: { values: SampleValues; onChange: (v: SampleValues) => void }) {
  const { t } = useAuth();
  const set = (k: keyof SampleValues) => (e: { target: { value: string } }) => onChange({ ...values, [k]: e.target.value });
  return (
    <>
      <Field label={t('sampleDescription')}><input className="input" required minLength={3} maxLength={500} value={values.description} onChange={set('description')} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('quantity')}><input className="input" type="number" required min={1} max={100000} step={1} value={values.quantity} onChange={set('quantity')} /></Field>
        <Field label={t('unit')}><input className="input" required maxLength={20} value={values.unit} onChange={set('unit')} /></Field>
      </div>
      <Field label={t('batchNumber')}><input className="input" maxLength={80} value={values.batchNumber} onChange={set('batchNumber')} /></Field>
      <Field label={t('serialNumbers')}><input className="input" maxLength={1000} value={values.serialNumbers} onChange={set('serialNumbers')} /></Field>
      <Field label={t('condition')}>
        <select className="input" value={values.condition} onChange={set('condition')}>
          {Object.entries(CONDITION_LABEL).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
      </Field>
      <Field label={t('conditionNotes')}><input className="input" required={values.condition !== 'GOOD'} maxLength={500} value={values.conditionNotes} onChange={set('conditionNotes')} /></Field>
      <Field label={t('receivedAt')}><input className="input" type="datetime-local" required value={values.receivedAt} onChange={set('receivedAt')} /></Field>
      <Field label={t('receivedFrom')}><input className="input" required minLength={2} maxLength={120} value={values.receivedFrom} onChange={set('receivedFrom')} /></Field>
    </>
  );
}
