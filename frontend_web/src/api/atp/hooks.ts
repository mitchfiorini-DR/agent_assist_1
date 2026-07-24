import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getActiveReport,
  getDashboard,
  getNetworkResolution,
  getRecords,
  loadSampleReport,
  sendAtpEmail,
  uploadAtpReport,
} from './api-requests';

export function useActiveReport() {
  return useQuery({
    queryKey: ['atp', 'active'],
    queryFn: getActiveReport,
  });
}

export function useDashboard(enabled = true) {
  return useQuery({
    queryKey: ['atp', 'dashboard'],
    queryFn: getDashboard,
    enabled,
  });
}

export function useRecords(query?: string, enabled = true) {
  return useQuery({
    queryKey: ['atp', 'records', query ?? ''],
    queryFn: () => getRecords(query),
    enabled,
  });
}

export function useUploadReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadAtpReport,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['atp'] });
    },
  });
}

export function useLoadSampleReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: loadSampleReport,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['atp'] });
    },
  });
}

export function useSendAtpEmail() {
  return useMutation({
    mutationFn: sendAtpEmail,
  });
}

export function useNetworkResolution(enabled = true) {
  return useQuery({
    queryKey: ['atp', 'resolution'],
    queryFn: getNetworkResolution,
    enabled,
    staleTime: 0,
    retry: false,
  });
}
