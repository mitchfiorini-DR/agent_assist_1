import { useCallback, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Package,
  Upload,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SupplyStatusBadge, supplyStatus } from '@/components/atp/severity';
import { PageShell } from '@/components/atp/page-shell';
import { RecommendationReviewDialog } from '@/components/atp/recommendation-review-dialog';
import { useSortedRecords, useTableSort } from '@/components/atp/use-table-sort';
import type { AtpRecord, IssueRecordReviewKey } from '@/api/atp/types';
import { useActiveReport, useDashboard, useUploadReport } from '@/api/atp/hooks';
import { cn } from '@/lib/utils';

type UploadState = 'idle' | 'uploading' | 'validating' | 'analyzing' | 'ready' | 'error';

const UPLOAD_LABELS: Record<UploadState, string> = {
  idle: 'Ready to upload',
  uploading: 'Uploading…',
  validating: 'Validating columns…',
  analyzing: 'Analyzing report…',
  ready: 'Analysis complete',
  error: 'Upload failed',
};

export function DashboardPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadState, setUploadState] = useState<UploadState>('idle');
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewIssue, setReviewIssue] = useState<IssueRecordReviewKey | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const { data: active } = useActiveReport();
  const { data: dashboard, refetch, isLoading: isDashboardLoading } = useDashboard(!!active?.loaded);
  const uploadMutation = useUploadReport();

  const processFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.csv')) {
        setError('Only .csv files are supported.');
        setUploadState('error');
        return;
      }
      setError(null);
      setUploadState('uploading');
      try {
        setUploadState('validating');
        setUploadState('analyzing');
        await uploadMutation.mutateAsync(file);
        await refetch();
        setUploadState('ready');
      } catch (err) {
        setUploadState('error');
        setError(err instanceof Error ? err.message : 'Upload failed.');
      }
    },
    [refetch, uploadMutation]
  );

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const metrics = dashboard?.metrics;
  const cannotComplete = dashboard?.cannot_complete_records ?? [];
  const potentialIssues = dashboard?.potential_issues ?? [];
  const issueRecords =
    dashboard?.issue_records ?? [...cannotComplete, ...potentialIssues];
  const isBusy =
    uploadMutation.isPending ||
    uploadState === 'uploading' ||
    uploadState === 'validating' ||
    uploadState === 'analyzing';

  return (
    <PageShell
      title="ATP Dashboard"
      description="Upload an ATP CSV to analyze fulfillment risk, review flagged orders, and prioritize resolutions."
      meta={
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Active report</span>
            <Badge variant="outline" className="font-mono text-xs">
              {active?.filename ?? 'None loaded'}
            </Badge>
          </div>
          {active?.analyzed_at ? (
            <span className="text-muted-foreground text-xs">
              Last analyzed {new Date(active.analyzed_at).toLocaleString()}
            </span>
          ) : null}
        </div>
      }
    >
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileSpreadsheet className="size-5 shrink-0" />
            Upload ATP Report
          </CardTitle>
          <CardDescription>Drag and drop a CSV export to analyze fulfillment risk.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            className={cn(
              'relative flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
              isDragging
                ? 'border-primary bg-primary/5'
                : 'border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/30',
              isBusy && 'pointer-events-none opacity-70'
            )}
            onDragOver={event => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            {isBusy ? (
              <Loader2 className="text-primary mb-3 size-8 animate-spin" />
            ) : (
              <Upload className="text-muted-foreground mb-3 size-8" />
            )}
            <p className="font-medium">Drop your ATP CSV here</p>
            <p className="text-muted-foreground mt-1 text-sm">or click to browse files</p>
            <Badge variant="secondary" className="mt-4">
              {UPLOAD_LABELS[uploadState]}
            </Badge>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) {
                void processFile(file);
              }
            }}
          />
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={isBusy}>
            Browse CSV
          </Button>
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Upload error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      {!metrics && !isDashboardLoading ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <Package className="text-muted-foreground size-10" />
            <p className="font-medium">No report loaded yet</p>
            <p className="text-muted-foreground max-w-md text-sm">
              Upload a CSV to see fulfillment metrics and flagged order lines.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {isDashboardLoading ? (
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" />
          Loading dashboard metrics…
        </div>
      ) : null}

      {metrics ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard
              title="Total Orders"
              value={metrics.total_orders}
              icon={Package}
              accent="border-l-primary"
            />
            <MetricCard
              title="Issues"
              subtitle="Avail.Qty < 0 or < Open Qty"
              value={metrics.issue_count ?? cannotComplete.length + potentialIssues.length}
              icon={AlertTriangle}
              accent="border-l-destructive"
              danger={(metrics.issue_count ?? 0) > 0}
            />
            <MetricCard
              title="Cannot Complete"
              subtitle="Avail.Qty < 0"
              value={metrics.cannot_complete_count}
              icon={AlertTriangle}
              accent="border-l-destructive"
              danger={metrics.cannot_complete_count > 0}
            />
            <MetricCard
              title="Shortfall"
              subtitle="Avail.Qty < Open Qty"
              value={metrics.potential_count}
              icon={ArrowUpDown}
              accent="border-l-amber-500"
            />
            <MetricCard
              title="OK"
              subtitle="Fulfillable"
              value={metrics.ok_count}
              icon={CheckCircle2}
              accent="border-l-emerald-500"
            />
          </div>
        </>
      ) : null}

      {issueRecords.length > 0 ? (
        <RecordsTable
          title="Flagged Order Lines"
          description={`${issueRecords.length} order line(s) where Avail.Qty < 0 or Avail.Qty < Open Qty`}
          records={issueRecords}
          variant="mixed"
          onReview={record => {
            setReviewIssue({
              sales_order: record.sales_order,
              plant: record.plant,
              material: record.material,
            });
            setReviewOpen(true);
          }}
        />
      ) : null}

      {metrics ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <RankedListCard
            title="Top At-Risk Plants"
            description="Plants with the most unfulfillable order lines"
            items={metrics.top_at_risk_plants.map(plant => ({
              label: plant.plant_description,
              value: plant.unfulfillable_orders,
            }))}
            maxValue={metrics.top_at_risk_plants[0]?.unfulfillable_orders ?? 1}
          />
          <RankedListCard
            title="Top At-Risk Regions"
            description="Destination regions with fulfillment errors"
            items={metrics.top_at_risk_regions.map(region => ({
              label: region.region,
              value: region.unfulfillable_orders,
            }))}
            maxValue={metrics.top_at_risk_regions[0]?.unfulfillable_orders ?? 1}
          />
        </div>
      ) : null}
      <RecommendationReviewDialog
        issue={reviewIssue}
        open={reviewOpen}
        onOpenChange={open => {
          setReviewOpen(open);
          if (!open) {
            setReviewIssue(null);
          }
        }}
      />
    </PageShell>
  );
}

type DashboardSortColumn =
  | 'sales_order'
  | 'plant_description'
  | 'material'
  | 'open_qty'
  | 'avail_qty'
  | 'delivery_date'
  | 'region'
  | 'severity';

function RecordsTable({
  title,
  description,
  records,
  variant,
  onReview,
}: {
  title: string;
  description: string;
  records: AtpRecord[];
  variant: 'error' | 'potential' | 'mixed';
  onReview?: (record: AtpRecord) => void;
}) {
  const { sort, toggleSort } = useTableSort<DashboardSortColumn>();
  const getSortValue = useCallback((record: AtpRecord, column: string) => {
    switch (column as DashboardSortColumn) {
      case 'sales_order':
        return record.sales_order;
      case 'plant_description':
        return record.plant_description;
      case 'material':
        return record.material;
      case 'open_qty':
        return record.open_qty;
      case 'avail_qty':
        return record.avail_qty;
      case 'delivery_date':
        return record.delivery_date;
      case 'region':
        return record.region;
      case 'severity':
        return supplyStatus(record);
      default:
        return '';
    }
  }, []);
  const sortedRecords = useSortedRecords(records, sort, getSortValue);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <CardTitle>{title}</CardTitle>
          <Badge variant={variant === 'error' ? 'destructive' : 'secondary'}>{records.length}</Badge>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <ScrollArea className="h-[360px]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-muted/50 sticky top-0 z-10 backdrop-blur-sm">
                <tr className="border-b text-left">
                  <SortableHeader label="Sales Order" column="sales_order" sort={sort} onSort={toggleSort} />
                  <SortableHeader label="Plant" column="plant_description" sort={sort} onSort={toggleSort} />
                  <SortableHeader label="Material" column="material" sort={sort} onSort={toggleSort} />
                  <SortableHeader label="Open Qty" column="open_qty" sort={sort} onSort={toggleSort} numeric />
                  <SortableHeader label="Avail Qty" column="avail_qty" sort={sort} onSort={toggleSort} numeric />
                  <SortableHeader label="Delivery" column="delivery_date" sort={sort} onSort={toggleSort} />
                  <SortableHeader label="Region" column="region" sort={sort} onSort={toggleSort} />
                  <SortableHeader label="Status" column="severity" sort={sort} onSort={toggleSort} />
                  {onReview ? <th className="px-3 py-2.5 text-right text-xs font-semibold tracking-wide uppercase">Review</th> : null}
                </tr>
              </thead>
              <tbody>
                {sortedRecords.map(record => (
                  <tr
                    key={`${record.sales_order}-${record.plant}-${record.delivery_date}`}
                    className={cn(
                      'hover:bg-muted/40 border-b transition-colors',
                      variant === 'error' && 'bg-destructive/[0.03]',
                      variant === 'potential' && 'bg-amber-500/[0.04]',
                      variant === 'mixed' &&
                        (supplyStatus(record) === 'no_supply'
                          ? 'bg-destructive/[0.03]'
                          : 'bg-amber-500/[0.04]')
                    )}
                  >
                    <td className="px-3 py-2.5 font-mono text-xs">{record.sales_order}</td>
                    <td className="max-w-[200px] truncate px-3 py-2.5" title={record.plant_description}>
                      {record.plant_description}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">{record.material}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{record.open_qty}</td>
                    <td
                      className={cn(
                        'px-3 py-2.5 text-right font-medium tabular-nums',
                        (record.avail_qty < 0 || record.avail_qty < record.open_qty) &&
                          'text-destructive'
                      )}
                    >
                      {record.avail_qty}
                    </td>
                    <td className="text-muted-foreground px-3 py-2.5">{record.delivery_date}</td>
                    <td className="px-3 py-2.5">{record.region}</td>
                    <td className="px-3 py-2.5">
                      <SupplyStatusBadge record={record} />
                    </td>
                    {onReview ? (
                      <td className="px-3 py-2.5 text-right">
                        <Button variant="outline" size="sm" onClick={() => onReview(record)}>
                          Review
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

function SortableHeader({
  label,
  column,
  sort,
  onSort,
  numeric = false,
}: {
  label: string;
  column: DashboardSortColumn;
  sort: { column: DashboardSortColumn | null; direction: 'asc' | 'desc' | null };
  onSort: (column: DashboardSortColumn) => void;
  numeric?: boolean;
}) {
  const isActive = sort.column === column;

  return (
    <th className={cn('px-3 py-2.5', numeric && 'text-right')}>
      <button
        type="button"
        className={cn(
          'hover:text-primary inline-flex items-center gap-1 text-xs font-semibold tracking-wide uppercase',
          isActive && 'text-primary',
          numeric && 'ml-auto'
        )}
        aria-sort={
          isActive ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'
        }
        onClick={() => onSort(column)}
      >
        {label}
        <ArrowUpDown className={cn('size-3', !isActive && 'opacity-40')} />
      </button>
    </th>
  );
}

function MetricCard({
  title,
  subtitle,
  value,
  icon: Icon,
  accent,
  danger = false,
}: {
  title: string;
  subtitle?: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  danger?: boolean;
}) {
  return (
    <Card className={cn('border-l-4 shadow-sm', accent)}>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div>
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
          {subtitle ? <CardDescription className="text-xs">{subtitle}</CardDescription> : null}
        </div>
        <div className="bg-muted rounded-md p-2">
          <Icon className={cn('size-4', danger && 'text-destructive')} />
        </div>
      </CardHeader>
      <CardContent>
        <div
          className={cn(
            'text-3xl font-bold tracking-tight tabular-nums',
            danger && 'text-destructive'
          )}
        >
          {value.toLocaleString()}
        </div>
      </CardContent>
    </Card>
  );
}

function RankedListCard({
  title,
  description,
  items,
  maxValue,
}: {
  title: string;
  description: string;
  items: Array<{ label: string; value: number }>;
  maxValue: number;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.length === 0 ? (
          <p className="text-muted-foreground text-sm">No at-risk entries in this report.</p>
        ) : (
          items.map(item => (
            <div key={item.label} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate" title={item.label}>
                  {item.label}
                </span>
                <Badge variant="destructive" className="shrink-0 tabular-nums">
                  {item.value}
                </Badge>
              </div>
              <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                <div
                  className="bg-destructive/70 h-full rounded-full transition-all"
                  style={{ width: `${Math.max((item.value / maxValue) * 100, 8)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
