import { Key } from '../i18n/translations';
import { useAuth } from '../lib/auth';
import {
  CAL_STATE_LABEL, CAL_STATE_STYLE, EQUIPMENT_STATUS_LABEL, EQUIPMENT_STATUS_STYLE,
  MNT_STATUS_LABEL, MNT_STATUS_STYLE,
} from '../lib/equipment';

function Badge({ value, labels, styles }: { value: string; labels: Record<string, Key>; styles: Record<string, string> }) {
  const { t } = useAuth();
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[value] ?? ''}`}>
      {labels[value] ? t(labels[value]) : value}
    </span>
  );
}

export const EquipmentStatusBadge = ({ status }: { status: string }) =>
  <Badge value={status} labels={EQUIPMENT_STATUS_LABEL} styles={EQUIPMENT_STATUS_STYLE} />;
export const CalibrationBadge = ({ state }: { state: string }) =>
  <Badge value={state} labels={CAL_STATE_LABEL} styles={CAL_STATE_STYLE} />;
export const MaintenanceBadge = ({ status }: { status: string }) =>
  <Badge value={status} labels={MNT_STATUS_LABEL} styles={MNT_STATUS_STYLE} />;
