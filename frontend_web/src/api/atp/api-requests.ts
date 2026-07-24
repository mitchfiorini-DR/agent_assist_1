import apiClient from '@/api/apiClient';
import type {
  ActiveReportResponse,
  DashboardResponse,
  IssueRecordReviewKey,
  RecordsResponse,
  RecommendationReviewResponse,
  SendEmailResponse,
  NetworkResolutionResponse,
  UploadResponse,
} from './types';

export async function getActiveReport(): Promise<ActiveReportResponse> {
  const { data } = await apiClient.get<ActiveReportResponse>('/v1/atp/active');
  return data;
}

export async function uploadAtpReport(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post<UploadResponse>('/v1/atp/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function loadSampleReport(): Promise<UploadResponse> {
  const { data } = await apiClient.post<UploadResponse>('/v1/atp/load-sample');
  return data;
}

export async function getDashboard(): Promise<DashboardResponse> {
  const { data } = await apiClient.get<DashboardResponse>('/v1/atp/dashboard');
  return data;
}

export async function getRecords(query?: string): Promise<RecordsResponse> {
  const { data } = await apiClient.get<RecordsResponse>('/v1/atp/records', {
    params: query ? { query } : undefined,
  });
  return data;
}

export async function getRecommendationReview(
  priority: number
): Promise<RecommendationReviewResponse> {
  const { data } = await apiClient.get<RecommendationReviewResponse>(
    `/v1/atp/recommendations/${priority}/review`
  );
  return data;
}

export async function recommendIssueRecord(
  issue: IssueRecordReviewKey
): Promise<RecommendationReviewResponse> {
  const { data } = await apiClient.post<RecommendationReviewResponse>(
    '/v1/atp/issues/recommend',
    issue
  );
  return data;
}

export async function getIssueRecordReview(
  issue: IssueRecordReviewKey
): Promise<RecommendationReviewResponse> {
  const { data } = await apiClient.get<RecommendationReviewResponse>('/v1/atp/issues/review', {
    params: {
      sales_order: issue.sales_order,
      plant: issue.plant,
      material: issue.material,
    },
  });
  return data;
}

export async function getNetworkResolution(): Promise<NetworkResolutionResponse> {
  const { data } = await apiClient.post<NetworkResolutionResponse>('/v1/atp/resolution');
  return data;
}

export async function sendAtpEmail(payload: {
  recipient: string;
  subject: string;
  body: string;
}): Promise<SendEmailResponse> {
  const { data } = await apiClient.post<SendEmailResponse>('/v1/atp/send-email', payload);
  return data;
}
