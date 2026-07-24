import { Badge } from '@/components/ui/badge';
import type { AtpRecord, AtpSeverity } from '@/api/atp/types';

export type SupplyStatus = 'no_supply' | 'under_supplied';

export function supplyStatus(record: Pick<AtpRecord, 'avail_qty' | 'open_qty'>): SupplyStatus {
  if (record.avail_qty <= 0) {
    return 'no_supply';
  }
  return 'under_supplied';
}

export function supplyStatusLabel(status: SupplyStatus): string {
  switch (status) {
    case 'no_supply':
      return 'No Supply';
    case 'under_supplied':
      return 'Under Supplied';
  }
}

export function SupplyStatusBadge({
  record,
}: {
  record: Pick<AtpRecord, 'avail_qty' | 'open_qty'>;
}) {
  const status = supplyStatus(record);
  return (
    <Badge variant={status === 'no_supply' ? 'destructive' : 'secondary'}>
      {supplyStatusLabel(status)}
    </Badge>
  );
}

export function severityLabel(severity: AtpSeverity): string {
  switch (severity) {
    case 'cannot_complete':
      return 'Cannot Complete';
    case 'critical':
      return 'Critical';
    case 'potential':
      return 'Potential';
    case 'ok':
      return 'OK';
    default:
      return severity;
  }
}

export function SeverityBadge({ severity }: { severity: AtpSeverity }) {
  const variant =
    severity === 'cannot_complete'
      ? 'destructive'
      : severity === 'critical'
        ? 'destructive'
        : severity === 'potential'
          ? 'secondary'
          : 'outline';

  return <Badge variant={variant}>{severityLabel(severity)}</Badge>;
}

export function formatRecordRows(records: AtpRecord[]) {
  return records.map(record => ({
    ...record,
    key: `${record.sales_order}-${record.plant}-${record.material}-${record.delivery_date}`,
  }));
}
