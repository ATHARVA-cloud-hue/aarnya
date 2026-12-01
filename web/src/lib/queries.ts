import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import * as api from './api';
import { DataError, fetchCells, fetchMeta } from './data';
import { fetchCorridors, type Corridors } from './corridors';
import { fetchForecast, type Forecast } from './forecast';
import { fetchReference, type Reference } from './reference';
import type { CellCollection, CellProps, Meta } from './schema';

/**
 * TanStack Query hooks.
 *
 * The three processed files are immutable for the life of a page load -- they
 * are rebuilt by the pipeline, not by the app -- so they are cached
 * indefinitely with no refetching. Retries are capped at one: section 11
 * forbids infinite spinners, and a missing file should surface as an error
 * state that tells the operator to run the pipeline.
 */

const STATIC = {
  staleTime: Infinity,
  gcTime: Infinity,
  retry: 1,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

export function useCells(): UseQueryResult<CellCollection, Error> {
  return useQuery({ queryKey: ['cells'], queryFn: fetchCells, ...STATIC });
}

export function useMeta(): UseQueryResult<Meta, Error> {
  return useQuery({ queryKey: ['meta'], queryFn: fetchMeta, ...STATIC });
}

/**
 * The driver-model bundle. Same caching rules as the other processed files:
 * it is rebuilt by the pipeline, never by the app.
 */
export function useForecast(): UseQueryResult<Forecast, Error> {
  return useQuery({
    queryKey: ['forecast'],
    queryFn: fetchForecast,
    ...STATIC,
  });
}

/** The modelled-connectivity bundle. Same caching rules as the other files. */
export function useCorridors(): UseQueryResult<Corridors, Error> {
  return useQuery({
    queryKey: ['corridors'],
    queryFn: fetchCorridors,
    ...STATIC,
  });
}

export function useReference(): UseQueryResult<Reference, Error> {
  return useQuery({
    queryKey: ['reference'],
    queryFn: fetchReference,
    ...STATIC,
  });
}

/**
 * The three datasets every screen needs, resolved together so a screen has a
 * single loading state rather than three staggered ones.
 */
export interface Grid {
  collection: CellCollection;
  cells: CellProps[];
  meta: Meta;
  reference: Reference;
}

export interface GridResult {
  data: Grid | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
}

export function useGrid(): GridResult {
  const cells = useCells();
  const meta = useMeta();
  const reference = useReference();

  const isLoading = cells.isLoading || meta.isLoading || reference.isLoading;
  const error =
    (cells.error as Error | null) ??
    (meta.error as Error | null) ??
    (reference.error as Error | null) ??
    null;

  const refetch = () => {
    void cells.refetch();
    void meta.refetch();
    void reference.refetch();
  };

  if (!cells.data || !meta.data || !reference.data) {
    return { data: null, isLoading, error, refetch };
  }

  return {
    data: {
      collection: cells.data,
      cells: cells.data.features.map((f) => f.properties),
      meta: meta.data,
      reference: reference.data,
    },
    isLoading,
    error,
    refetch,
  };
}

// ---------------------------------------------------------------------------
// API-backed queries.
//
// These reach the FastAPI service, which may legitimately not be running --
// the read screens work from the bundled files. So they retry only once and
// the screens show an explicit "API offline" state rather than an empty one,
// which would imply there is simply no data.
// ---------------------------------------------------------------------------

const LIVE = { retry: 1, refetchOnWindowFocus: false } as const;

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: api.fetchHealth,
    staleTime: 30_000,
    ...LIVE,
  });
}

export function useChannels() {
  return useQuery({
    queryKey: ['channels'],
    queryFn: api.fetchChannels,
    staleTime: 60_000,
    ...LIVE,
  });
}

export function useRecipients(tier?: string) {
  return useQuery({
    queryKey: ['recipients', tier ?? 'all'],
    queryFn: () => api.fetchRecipients(tier),
    staleTime: 60_000,
    ...LIVE,
  });
}

export function useAlerts() {
  return useQuery({
    queryKey: ['alerts'],
    queryFn: api.fetchAlerts,
    staleTime: 5_000,
    ...LIVE,
  });
}

export function useDispatchLog() {
  return useQuery({
    queryKey: ['dispatch'],
    queryFn: api.fetchDispatchLog,
    staleTime: 5_000,
    ...LIVE,
  });
}

export function useAuditLog() {
  return useQuery({
    queryKey: ['audit'],
    queryFn: api.fetchAudit,
    staleTime: 5_000,
    ...LIVE,
  });
}

export function useAlertTemplate(
  tier: string,
  cellId?: string | null,
  locality?: string | null,
) {
  return useQuery({
    queryKey: ['template', tier, cellId ?? null, locality ?? null],
    queryFn: () => api.fetchTemplate(tier, cellId, locality),
    staleTime: Infinity,
    ...LIVE,
  });
}

/** Compose a draft. Composing never sends anything. */
export function useCreateAlert() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.createAlert,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['alerts'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

/** Operator confirmation -- the only path that can dispatch. */
export function useConfirmAlert() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (args: {
      publicId: string;
      operator: string;
      provider?: string;
      recipients?: string[];
      reason?: string | null;
    }) =>
      api.confirmAlert(args.publicId, {
        operator: args.operator,
        provider: args.provider,
        recipients: args.recipients,
        reason: args.reason,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['alerts'] });
      void client.invalidateQueries({ queryKey: ['dispatch'] });
      void client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

/** Human-readable reason an API call failed, for an error state. */
export function describeApiError(error: unknown): string {
  if (error instanceof api.ApiUnreachable) return error.message;
  if (error instanceof api.ApiError) {
    return error.detail ? `${error.message}: ${error.detail}` : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}


/**
 * Human-readable detail for a data-loading failure.
 *
 * `DataError` already carries a precise detail string naming the pipeline
 * command that would fix it, so prefer that over the generic message.
 */
export function describeDataError(error: unknown): string {
  if (error instanceof DataError) {
    return error.detail ? `${error.message} ${error.detail}` : error.message;
  }
  if (error == null) return 'Run the pipeline: python -m pipeline.ingest --validate';
  return describeApiError(error);
}
