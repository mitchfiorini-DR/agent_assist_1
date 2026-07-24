import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SeverityBadge } from '@/components/atp/severity';
import { useActiveReport, useRecords } from '@/api/atp/hooks';

export function RecordsPage() {
  const [query, setQuery] = useState('');
  const { data: active } = useActiveReport();
  const { data, isLoading } = useRecords(query || undefined, !!active?.loaded);

  const records = useMemo(() => {
    if (!data) {
      return [];
    }
    return data.matching_records ?? data.records ?? [];
  }, [data]);

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <div>
        <h1 className="text-2xl font-semibold">ATP Records</h1>
        <p className="text-muted-foreground text-sm">
          Search order lines from the active report: {active?.filename ?? 'None loaded'}
        </p>
      </div>

      <Input
        placeholder="Search by plant, sales order, region, material..."
        value={query}
        onChange={event => setQuery(event.target.value)}
      />

      <Card className="flex-1">
        <CardHeader>
          <CardTitle>
            {isLoading ? 'Loading records...' : `${records.length} record(s)`}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[calc(100vh-260px)]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Sales Order</th>
                  <th className="p-2">Plant</th>
                  <th className="p-2">Material</th>
                  <th className="p-2">Open Qty</th>
                  <th className="p-2">Conf Delv</th>
                  <th className="p-2">Avail Qty</th>
                  <th className="p-2">Delivery</th>
                  <th className="p-2">Region</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map(record => (
                  <tr
                    key={`${record.sales_order}-${record.plant}-${record.material}-${record.delivery_date}`}
                    className={
                      record.severity === 'cannot_complete' || record.severity === 'critical'
                        ? 'bg-destructive/5 border-b'
                        : record.severity === 'potential'
                          ? 'bg-amber-500/5 border-b'
                          : 'border-b'
                    }
                  >
                    <td className="p-2">{record.sales_order}</td>
                    <td className="p-2">{record.plant_description}</td>
                    <td className="p-2">{record.material}</td>
                    <td className="p-2">{record.open_qty}</td>
                    <td className="p-2">{record.conf_delv_qty}</td>
                    <td className="p-2">{record.avail_qty}</td>
                    <td className="p-2">{record.delivery_date}</td>
                    <td className="p-2">{record.region}</td>
                    <td className="p-2">
                      <SeverityBadge severity={record.severity} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}
