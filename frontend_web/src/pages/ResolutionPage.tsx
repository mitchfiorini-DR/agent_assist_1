import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Truck, XCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageShell } from '@/components/atp/page-shell';
import { useActiveReport, useNetworkResolution } from '@/api/atp/hooks';
import { getApiErrorMessage } from '@/api/utils';

export function ResolutionPage() {
  const { data: active } = useActiveReport();
  const hasReport = !!active?.loaded;
  const { data, isLoading, isError, error, refetch, isFetching } = useNetworkResolution(hasReport);

  const isBusy = isLoading || isFetching;

  return (
    <PageShell
      title="Resolution"
      description="Network-wide plan to cover under-supplied shipments using available inventory. Optimized for fewest moves and shortest lanes — no cost data is inferred."
      meta={
        hasReport ? (
          <Button
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => void refetch()}
          >
            {isBusy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Regenerate plan
          </Button>
        ) : null
      }
    >
      {!hasReport ? (
        <Alert>
          <AlertDescription>
            Upload an ATP report on the Dashboard to generate a resolution plan.
          </AlertDescription>
        </Alert>
      ) : null}

      {hasReport && isBusy && !data ? (
        <div className="text-muted-foreground flex items-center gap-2 py-12 text-sm">
          <Loader2 className="size-5 animate-spin" />
          Generating network resolution plan… this may take 1–2 minutes.
        </div>
      ) : null}

      {isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {getApiErrorMessage(error, 'Unable to generate resolution plan.')}
          </AlertDescription>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      ) : null}

      {data?.status === 'ok' ? (
        <>
          {data.issues_truncated ? (
            <Alert>
              <AlertTriangle className="size-4" />
              <AlertDescription>
                Plan covers the first {data.planned_issue_count} of {data.total_issue_count}{' '}
                flagged lines (priority order). Upload a smaller subset or use Chat for individual
                lines beyond this batch.
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Total flagged"
              value={data.total_issue_count}
              icon={<AlertTriangle className="text-amber-600" />}
            />
            <MetricCard
              label="Resolved"
              value={data.resolved_count}
              icon={<CheckCircle2 className="text-emerald-600" />}
              highlight="success"
            />
            <MetricCard
              label="Unresolved"
              value={data.unresolved_count}
              icon={<XCircle className="text-destructive" />}
              highlight={data.unresolved_count > 0 ? 'danger' : undefined}
            />
            <MetricCard
              label="Transfers"
              value={data.transfers.length}
              icon={<Truck className="text-primary" />}
            />
          </div>

          {data.summary ? (
            <Card>
              <CardHeader>
                <CardTitle>Executive summary</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-pretty">{data.summary}</p>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Shipment transfers</CardTitle>
              <CardDescription>
                Recommended moves from surplus plants to cover under-supplied destinations
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.transfers.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No inventory transfers recommended — see unresolved issues for alternate paths.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.transfers.map((transfer, index) => (
                    <div
                      key={`${transfer.from_plant}-${transfer.to_plant}-${transfer.material}-${index}`}
                      className="bg-muted/30 rounded-lg border p-4"
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="font-mono">
                          {transfer.material}
                        </Badge>
                        <Badge variant="outline">{formatQty(transfer.quantity)} units</Badge>
                      </div>
                      <p className="text-sm font-medium">
                        {transfer.from_plant_description} ({transfer.from_plant}) →{' '}
                        {transfer.to_plant_description} ({transfer.to_plant})
                      </p>
                      <p className="text-muted-foreground mt-1 text-sm leading-relaxed text-pretty">
                        {transfer.rationale}
                      </p>
                      {transfer.covers_issue_keys.length > 0 ? (
                        <p className="text-muted-foreground mt-2 text-xs">
                          Covers: {transfer.covers_issue_keys.join(', ')}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <IssueListCard
              title="Resolved issues"
              description={`${data.resolved_count} line(s) with a viable path`}
              emptyMessage="No issues resolved in this plan."
              items={data.resolved_issues.map(issue => ({
                key: issue.issue_key,
                headline: `SO ${issue.sales_order} · ${issue.material}`,
                sub: issue.resolution_summary,
                badge: issue.resolution_type.replace(/_/g, ' '),
              }))}
              variant="success"
            />
            <IssueListCard
              title="Unresolved issues"
              description={`${data.unresolved_count} line(s) still need action`}
              emptyMessage="All planned issues are resolved."
              items={data.unresolved_issues.map(issue => ({
                key: issue.issue_key,
                headline: `SO ${issue.sales_order} · ${issue.material}`,
                sub: issue.reason,
                badge: `shortfall ${issue.shortfall_qty}`,
              }))}
              variant="danger"
            />
          </div>
        </>
      ) : null}
    </PageShell>
  );
}

function MetricCard({
  label,
  value,
  icon,
  highlight,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  highlight?: 'success' | 'danger';
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <div className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
          {icon}
        </div>
        <div>
          <p className="text-muted-foreground text-xs">{label}</p>
          <p
            className={
              highlight === 'success'
                ? 'text-2xl font-semibold text-emerald-600'
                : highlight === 'danger'
                  ? 'text-2xl font-semibold text-destructive'
                  : 'text-2xl font-semibold'
            }
          >
            {value}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function formatQty(value: number) {
  return Number.isInteger(value)
    ? String(value)
    : value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function IssueListCard({
  title,
  description,
  emptyMessage,
  items,
  variant,
}: {
  title: string;
  description: string;
  emptyMessage: string;
  items: Array<{ key: string; headline: string; sub: string; badge: string }>;
  variant: 'success' | 'danger';
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-muted-foreground text-sm">{emptyMessage}</p>
        ) : (
          <ul className="max-h-96 space-y-3 overflow-y-auto">
            {items.map(item => (
              <li key={item.key} className="rounded-lg border p-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="font-medium">{item.headline}</span>
                  <Badge variant={variant === 'success' ? 'secondary' : 'outline'}>
                    {item.badge}
                  </Badge>
                </div>
                <p className="text-muted-foreground leading-relaxed text-pretty">{item.sub}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
