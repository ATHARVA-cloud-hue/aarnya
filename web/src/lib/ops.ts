import { z } from 'zod';
import { ApiError, ApiUnreachable, BASE, request } from './api';
import { tierSchema } from './schema';

/**
 * Client for the write path: citizen reports, camera frames, recipient groups,
 * threshold tuning and pipeline status.
 *
 * Split from `api.ts` to mirror `api/operations.py` on the server, so the
 * endpoints that change state are grouped on both sides of the wire.
 *
 * Multipart uploads bypass `request` deliberately: it sets a JSON content
 * type, and a multipart body must let the browser set its own boundary.
 */

async function postForm<T>(
  path: string,
  form: FormData,
  schema: z.ZodType<T>,
  what: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { method: 'POST', body: form });
  } catch (cause) {
    throw new ApiUnreachable(cause);
  }
  if (!response.ok) {
    let detail: string | undefined;
    try {
      const body = (await response.json()) as { detail?: unknown };
      detail =
        typeof body.detail === 'string'
          ? body.detail
          : JSON.stringify(body.detail);
    } catch {
      detail = undefined;
    }
    throw new ApiError(
      `${what} failed (HTTP ${response.status})`,
      response.status,
      detail,
    );
  }
  return schema.parse(await response.json());
}

// ---------------------------------------------------------------------------
// Citizen reports
//
// The asymmetry rule lives on the server; these types carry it to the UI so a
// screen cannot accidentally treat an unverified report as evidence.
// ---------------------------------------------------------------------------

export const REPORT_KINDS = [
  { value: 'sighting', label: 'Sighting' },
  { value: 'pugmark', label: 'Pugmark' },
  { value: 'livestock_kill', label: 'Livestock kill' },
  { value: 'pet_kill', label: 'Pet kill' },
  { value: 'scat', label: 'Scat' },
] as const;

export const reportSchema = z.object({
  id: z.number(),
  public_id: z.string(),
  created_at: z.string(),
  kind: z.string(),
  locality: z.string().nullable(),
  lat: z.number(),
  lon: z.number(),
  cell_id: z.string().nullable(),
  description: z.string().nullable(),
  photo: z.string().nullable(),
  reporter: z.string().nullable(),
  channel: z.string(),
  status: z.enum(['unverified', 'verified', 'rejected']),
  verified_by: z.string().nullable(),
  verified_at: z.string().nullable(),
  reject_reason: z.string().nullable(),
});

export type Report = z.infer<typeof reportSchema>;
export type ReportStatus = Report['status'];

export const reportListSchema = z.object({
  reports: z.array(reportSchema),
  counts: z.object({
    unverified: z.number(),
    verified: z.number(),
    rejected: z.number(),
    total: z.number(),
  }),
  trigger_rule: z.string(),
});

export type ReportList = z.infer<typeof reportListSchema>;

export const fetchReports = () => request('/reports', reportListSchema);

export interface ReportDraft {
  kind: string;
  lat: number;
  lon: number;
  locality?: string;
  description?: string;
  reporter?: string;
  photo?: File | null;
}

export function createReport(draft: ReportDraft): Promise<Report> {
  const form = new FormData();
  form.set('kind', draft.kind);
  form.set('lat', String(draft.lat));
  form.set('lon', String(draft.lon));
  if (draft.locality) form.set('locality', draft.locality);
  if (draft.description) form.set('description', draft.description);
  if (draft.reporter) form.set('reporter', draft.reporter);
  if (draft.photo) form.set('photo', draft.photo);

  return postForm(
    '/reports',
    form,
    z.object({ report: reportSchema, note: z.string() }),
    'report submission',
  ).then((r) => r.report);
}

export const judgeReport = (
  publicId: string,
  status: 'verified' | 'rejected',
  volunteer: string,
  reason?: string,
) =>
  request(
    `/reports/${encodeURIComponent(publicId)}/verdict`,
    z.object({
      report: reportSchema,
      verified_in_cell: z.number(),
      counts_toward_trigger: z.boolean(),
    }),
    { method: 'POST', body: JSON.stringify({ status, volunteer, reason }) },
  );

// ---------------------------------------------------------------------------
// Camera network
// ---------------------------------------------------------------------------

export const detectorStatusSchema = z.object({
  model: z.string(),
  vendor: z.string(),
  licence: z.string(),
  cost: z.number(),
  runs_on_device: z.boolean(),
  active_detector: z.string(),
  inference_available: z.boolean(),
  reason: z.string().nullable(),
  feature_flag: z.string(),
  feature_flag_set: z.boolean(),
  requirements: z.array(z.string()),
  categories: z.array(z.string()),
});

export type DetectorStatus = z.infer<typeof detectorStatusSchema>;

export const detectionResultSchema = z.object({
  status: z.enum(['run', 'not_run', 'failed']),
  frame_id: z.string(),
  model: z.string().nullable(),
  reason: z.string().nullable(),
  runtime_ms: z.number().nullable(),
  detection_count: z.number(),
  detections: z.array(
    z.object({
      category: z.string(),
      confidence: z.number(),
      bbox: z.array(z.number()),
    }),
  ),
  /** False means no model looked at the frame -- not "the frame was empty". */
  inference_ran: z.boolean(),
});

export type DetectionResult = z.infer<typeof detectionResultSchema>;

export const fetchCameraStatus = () =>
  request(
    '/cameras/status',
    z.object({ detector: detectorStatusSchema, feed_status: z.string() }),
  );

export const frameUploadSchema = z.object({
  upload_id: z.string(),
  bytes: z.number(),
  station: z.string().nullable(),
  stored_outside_repo: z.boolean(),
  result: detectionResultSchema,
  detector: detectorStatusSchema,
});

export type FrameUpload = z.infer<typeof frameUploadSchema>;

export function uploadFrame(file: File, station?: string): Promise<FrameUpload> {
  const form = new FormData();
  form.set('frame', file);
  if (station) form.set('station', station);
  return postForm('/cameras/frames', form, frameUploadSchema, 'frame upload');
}

// ---------------------------------------------------------------------------
// Admin: thresholds, recipients, pipeline
// ---------------------------------------------------------------------------

export const thresholdSchema = z.object({
  key: z.string(),
  value: z.number(),
  label: z.string().nullable(),
  updated_at: z.string().nullable(),
  updated_by: z.string().nullable(),
});

export type Threshold = z.infer<typeof thresholdSchema>;

export const fetchThresholds = () =>
  request('/thresholds', z.object({ thresholds: z.array(thresholdSchema) }));

export const updateThresholds = (
  values: Record<string, number>,
  operator: string,
) =>
  request('/thresholds', z.object({ thresholds: z.array(thresholdSchema) }), {
    method: 'PUT',
    body: JSON.stringify({ values, operator }),
  });

export const recomputeSchema = z.object({
  changed: z.number(),
  counts: z.record(z.string(), z.number()),
  cutoffs: z.object({
    red: z.number(),
    orange: z.number(),
    yellow: z.number(),
    percentiles: z.record(z.string(), z.number()),
  }),
  habitat_threshold: z.number(),
  habitat_fired: z.number(),
  /** The shipped validation reference. Never written to by a recompute. */
  baseline: z.object({
    label: z.string(),
    tier_counts: z.record(z.string(), z.number()),
    habitat_triggers: z.number(),
    note: z.string(),
  }),
});

export type RecomputeResult = z.infer<typeof recomputeSchema>;

export const recomputeTiers = (operator: string) =>
  request('/thresholds/recompute', recomputeSchema, {
    method: 'POST',
    body: JSON.stringify({ operator }),
  });

export const recipientSchema = z.object({
  id: z.number(),
  tier: tierSchema,
  name: z.string(),
  channel: z.string(),
  target: z.string().nullable(),
  enabled: z.boolean(),
});

export interface RecipientDraft {
  tier: string;
  name: string;
  channel: string;
  target: string;
  enabled: boolean;
  operator: string;
}

export const createRecipient = (draft: RecipientDraft) =>
  request('/recipients', z.object({ group: recipientSchema }), {
    method: 'POST',
    body: JSON.stringify(draft),
  });

export const updateRecipient = (id: number, draft: RecipientDraft) =>
  request(`/recipients/${id}`, z.object({ group: recipientSchema }), {
    method: 'PUT',
    body: JSON.stringify(draft),
  });

export const deleteRecipient = (id: number, operator: string) =>
  request(
    `/recipients/${id}?operator=${encodeURIComponent(operator)}`,
    z.object({ deleted: z.number() }),
    { method: 'DELETE' },
  );

const looseRow = z.record(z.string(), z.unknown());

export const pipelineStatusSchema = z.object({
  runs: z.array(looseRow),
  layers: z.array(looseRow),
  command: z.string(),
  grid_extent: z.string(),
  note: z.string(),
});

export type PipelineStatus = z.infer<typeof pipelineStatusSchema>;

export const fetchPipelineStatus = () =>
  request('/pipeline', pipelineStatusSchema);
