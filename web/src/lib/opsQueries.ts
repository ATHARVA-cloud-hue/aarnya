import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ops from './ops';

/**
 * TanStack Query hooks for the write path.
 *
 * Same contract as the hooks in `queries.ts`: the FastAPI service may
 * legitimately not be running, because the read screens work from the bundled
 * files. So these retry once and the screens show an explicit "API offline"
 * state rather than an empty one, which would imply there is simply no data.
 */

const LIVE = { retry: 1, refetchOnWindowFocus: false } as const;

export function useReports() {
  return useQuery({
    queryKey: ['reports'],
    queryFn: ops.fetchReports,
    staleTime: 5_000,
    ...LIVE,
  });
}

export function useCreateReport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: ops.ReportDraft) => ops.createReport(draft),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reports'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useJudgeReport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (args: {
      publicId: string;
      status: 'verified' | 'rejected';
      volunteer: string;
      reason?: string;
    }) =>
      ops.judgeReport(args.publicId, args.status, args.volunteer, args.reason),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reports'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useCameraStatus() {
  return useQuery({
    queryKey: ['camera-status'],
    queryFn: ops.fetchCameraStatus,
    staleTime: 60_000,
    ...LIVE,
  });
}

export function useUploadFrame() {
  return useMutation({
    mutationFn: (args: { file: File; station?: string }) =>
      ops.uploadFrame(args.file, args.station),
  });
}

export function useThresholds() {
  return useQuery({
    queryKey: ['thresholds'],
    queryFn: ops.fetchThresholds,
    staleTime: 30_000,
    ...LIVE,
  });
}

export function useUpdateThresholds() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (args: {
      values: Record<string, number>;
      operator: string;
    }) => ops.updateThresholds(args.values, args.operator),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['thresholds'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useRecomputeTiers() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (operator: string) => ops.recomputeTiers(operator),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['thresholds'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function usePipelineStatus() {
  return useQuery({
    queryKey: ['pipeline'],
    queryFn: ops.fetchPipelineStatus,
    staleTime: 30_000,
    ...LIVE,
  });
}

function useRecipientMutation<T>(fn: (arg: T) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['recipients'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export const useCreateRecipient = () =>
  useRecipientMutation((draft: ops.RecipientDraft) =>
    ops.createRecipient(draft),
  );

export const useUpdateRecipient = () =>
  useRecipientMutation((args: { id: number; draft: ops.RecipientDraft }) =>
    ops.updateRecipient(args.id, args.draft),
  );

export const useDeleteRecipient = () =>
  useRecipientMutation((args: { id: number; operator: string }) =>
    ops.deleteRecipient(args.id, args.operator),
  );
