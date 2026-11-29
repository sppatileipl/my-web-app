import { useQuery } from '@tanstack/react-query';
import { errorText, fetchAll } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Equipment } from '../lib/equipment';
import { ErrorBox, Field } from './ui';

/** Used when a record is added from a register page. Retired equipment is not offered. */
export function EquipmentSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useAuth();
  const query = useQuery({
    queryKey: ['equipment', 'options'], refetchOnMount: 'always',
    queryFn: () => fetchAll<Equipment>('/equipment', {}),
  });
  return (
    <>
      <ErrorBox message={query.error ? errorText(query.error) : ''} />
      <Field label={t('equipmentItem')}>
        <select className="input" required value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{query.isLoading ? t('loading') : t('chooseEquipment')}</option>
          {query.data?.filter((e) => e.status !== 'RETIRED').map((e) => (
            <option key={e.id} value={e.id}>{e.equipmentCode} · {e.name}</option>
          ))}
        </select>
      </Field>
    </>
  );
}
