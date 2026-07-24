import { useQuery } from '@tanstack/react-query';
import type { IssueRecordReviewKey, RecommendationReviewResponse } from './types';
import { recommendIssueRecord } from './api-requests';

export function useIssueRecordReview(issue: IssueRecordReviewKey | null) {
  return useQuery({
    queryKey: ['atp', 'issue-recommend', issue?.sales_order, issue?.plant, issue?.material],
    queryFn: () => recommendIssueRecord(issue as IssueRecordReviewKey),
    enabled: !!issue?.sales_order && !!issue?.plant && !!issue?.material,
    staleTime: 0,
  });
}

export type { RecommendationReviewResponse };
