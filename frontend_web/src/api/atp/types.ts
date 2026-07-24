export type AtpSeverity = 'cannot_complete' | 'critical' | 'potential' | 'ok' | 'stock';

export interface AtpRecord {
  plant: string;
  plant_description: string;
  material: string;
  sales_order: string;
  sales_order_qty: number;
  avail_qty: number;
  conf_delv_qty: number;
  open_qty: number;
  delivery_date: string;
  ship_date: string;
  inv_avail_date: string;
  mrp_element: string;
  city: string;
  region: string;
  severity: AtpSeverity;
}

export interface DashboardMetrics {
  total_orders: number;
  cannot_complete_count: number;
  critical_count: number;
  potential_count: number;
  issue_count: number;
  ok_count: number;
  top_at_risk_plants: Array<{ plant_description: string; unfulfillable_orders: number }>;
  top_at_risk_regions: Array<{ region: string; unfulfillable_orders: number }>;
  fee_exposure_estimate: string;
}

export interface ActiveReportResponse {
  filename: string | null;
  file_path: string | null;
  analyzed_at: string | null;
  loaded: boolean;
}

export interface UploadResponse {
  validation_status: string;
  file_path: string;
  filename: string;
  row_count: number;
  dashboard: DashboardMetrics;
  cannot_complete_records: AtpRecord[];
  potential_issues: AtpRecord[];
  issue_records?: AtpRecord[];
  recommendations?: AtpRecommendationSummary[];
}

export interface DashboardResponse {
  active_report: string | null;
  analyzed_at: string | null;
  metrics: DashboardMetrics;
  cannot_complete_records: AtpRecord[];
  potential_issues: AtpRecord[];
  issue_records?: AtpRecord[];
  recommendations?: AtpRecommendationSummary[];
}

export interface RecordsResponse {
  records?: AtpRecord[];
  matching_records?: AtpRecord[];
  match_count: number;
}

export interface AtpRecommendationSummary {
  priority: number;
  action: string;
  sales_order?: string;
  plant_description?: string;
  material?: string;
  destination?: string;
}

export interface RecommendationReviewResponse {
  status: string;
  priority?: number | null;
  sales_order?: string;
  plant?: string;
  material?: string;
  summary: string;
  details: {
    sales_order: string;
    plant_description: string;
    material: string;
    destination: string;
    avail_qty: number | null;
    open_qty: number | null;
    conf_delv_qty: number | null;
    delivery_date: string;
    ship_date: string;
    severity: string;
    primary_action: string;
    resolution_rationale: string;
  };
  suggested_actions: string[];
  transfer_options: Array<{
    plant_description: string;
    avail_qty?: number;
    source_region?: string;
    rationale?: string;
  }>;
  order_lines: AtpRecord[];
  email: {
    subject: string;
    body: string;
    recipient_placeholder: string;
  };
}

export interface IssueRecordReviewKey {
  sales_order: string;
  plant: string;
  material: string;
}

export interface SendEmailResponse {
  status: string;
  message_id: string;
}

export interface NetworkTransferPlan {
  from_plant: string;
  from_plant_description: string;
  to_plant: string;
  to_plant_description: string;
  material: string;
  quantity: number;
  covers_issue_keys: string[];
  rationale: string;
}

export interface ResolvedIssuePlan {
  issue_key: string;
  sales_order: string;
  plant: string;
  material: string;
  resolution_type: string;
  resolution_summary: string;
}

export interface UnresolvedIssuePlan {
  issue_key: string;
  sales_order: string;
  plant: string;
  material: string;
  shortfall_qty: number;
  reason: string;
}

export interface NetworkResolutionResponse {
  status: string;
  message?: string;
  summary?: string;
  total_issue_count: number;
  planned_issue_count: number;
  issues_truncated: boolean;
  resolved_count: number;
  unresolved_count: number;
  transfers: NetworkTransferPlan[];
  resolved_issues: ResolvedIssuePlan[];
  unresolved_issues: UnresolvedIssuePlan[];
}
