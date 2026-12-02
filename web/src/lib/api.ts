import { z } from 'zod';
import { cellPropsSchema, tierSchema } from './schema';

/**
 * FastAPI client.
 *
 * The read screens work from the bundled GeoJSON, so the API is additive: it
 * carries the write path (alerts, dispatch, reports, threshold tuning) and
 * the server-generated CSV. Every call therefore has to fail *softly* -- if
 * the service is not running, the UI says so and keeps working, rather than
 * presenting an empty screen as if there were no data.
 *
 * Responses are validated with Zod before reaching a component.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ApiUnreachable extends Error {
  constructor(readonly reason: unknown) {
    super(
      'The Aarnya API is not reachable. Start it with: ' +
        'python -m uvicorn api.main:app --port 8000',
    );
    this.name = 'ApiUnreachable';
  }
}

export const BASE = '/api';

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
      ...init,
    });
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
      detail = await response.text().catch(() => undefined);
    }
    throw new ApiError(
      `${path} failed (HTTP ${response.status})`,
      response.status,
      detail,
    );
  }

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ApiError(
      `${path} returned an unexpected shape`,
      200,
      parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    );
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Health and channels
// ---------------------------------------------------------------------------

export const healthSchema = z.object({
  status: z.string(),
  cells: z.number().optional(),
  last_pipeline_run: z.string().nullable().optional(),
  pipeline_validated: z.boolean().nullable().optional(),
  megadetector_enabled: z.boolean().optional(),
  detail: z.string().optional(),
});

export type Health = z.infer<typeof healthSchema>;

export const fetchHealth = () => request('/health', healthSchema);

export const channelSchema = z.object({
  provider: z.string(),
  label: z.string(),
  channel: z.string(),
  configured: z.boolean(),
  note: z.string(),
});

export type Channel = z.infer<typeof channelSchema>;

export const fetchChannels = () =>
  request(
    '/channels',
    z.object({
      channels: z.array(channelSchema),
      auto_send: z.boolean(),
      policy: z.string(),
    }),
  );

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------

export const cellDetailSchema = cellPropsSchema.extend({
  geometry: z.object({
    type: z.literal('Polygon'),
    coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))),
  }),
  reports: z.array(
    z.object({
      public_id: z.string(),
      created_at: z.string(),
      kind: z.string(),
      status: z.string(),
    }),
  ),
  alerts: z.array(
    z.object({
      public_id: z.string(),
      created_at: z.string(),
      tier: tierSchema,
      status: z.string(),
    }),
  ),
  verified_report_count: z.number(),
});

export type CellDetail = z.infer<typeof cellDetailSchema>;

export const fetchCellDetail = (cellId: string) =>
  request(`/cells/${encodeURIComponent(cellId)}`, cellDetailSchema);

/** The URL the browser downloads the server-generated CSV from. */
export function csvUrl(params: { tier?: string; search?: string }): string {
  const query = new URLSearchParams();
  if (params.tier) query.set('tier', params.tier);
  if (params.search) query.set('search', params.search);
  const qs = query.toString();
  return `${BASE}/cells.csv${qs ? `?${qs}` : ''}`;
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------

export const doctrineRefSchema = z.object({
  tier: tierSchema,
  label: z.string(),
  condition: z.string(),
  notify: z.string(),
  action: z.string(),
  recipients: z.array(z.string()),
  sends_message: z.boolean(),
});

export const templateSchema = z.object({
  tier: tierSchema,
  cell_id: z.string().nullable(),
  locality: z.string().nullable(),
  message: z.string(),
  sends_message: z.boolean(),
  doctrine: doctrineRefSchema.nullable(),
});

export type AlertTemplate = z.infer<typeof templateSchema>;

export const fetchTemplate = (
  tier: string,
  cellId?: string | null,
  locality?: string | null,
) => {
  const query = new URLSearchParams({ tier });
  if (cellId) query.set('cell_id', cellId);
  if (locality) query.set('locality', locality);
  return request(`/alerts/template?${query}`, templateSchema);
};

export const alertSchema = z.object({
  id: z.number(),
  public_id: z.string(),
  created_at: z.string(),
  tier: tierSchema,
  cell_id: z.string().nullable(),
  locality: z.string().nullable(),
  message: z.string(),
  status: z.string(),
  operator: z.string().nullable(),
  confirmed_at: z.string().nullable(),
  reason: z.string().nullable(),
});

export type Alert = z.infer<typeof alertSchema>;

export const createAlert = (body: {
  tier: string;
  cell_id?: string | null;
  locality?: string | null;
  message?: string;
  operator?: string;
}) =>
  request('/alerts', alertSchema, {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const dispatchResultSchema = z.object({
  alert: alertSchema,
  dispatch: z.object({
    channel: z.string(),
    provider: z.string(),
    status: z.string(),
    detail: z.string(),
    recipients: z.array(z.string()),
    link: z.string().nullable(),
  }),
});

export type DispatchResult = z.infer<typeof dispatchResultSchema>;

export const confirmAlert = (
  publicId: string,
  body: {
    operator: string;
    provider?: string;
    recipients?: string[];
    reason?: string | null;
  },
) =>
  request(
    `/alerts/${encodeURIComponent(publicId)}/confirm`,
    dispatchResultSchema,
    { method: 'POST', body: JSON.stringify(body) },
  );

export const fetchAlerts = () =>
  request('/alerts', z.object({ alerts: z.array(alertSchema) }));

export const dispatchEntrySchema = z.object({
  id: z.number(),
  alert_id: z.number().nullable(),
  dispatched_at: z.string(),
  tier: tierSchema,
  cell_id: z.string().nullable(),
  locality: z.string().nullable(),
  channel: z.string(),
  provider: z.string(),
  recipients: z.array(z.string()),
  operator: z.string(),
  status: z.string(),
  detail: z.string().nullable(),
  message: z.string(),
});

export type DispatchEntry = z.infer<typeof dispatchEntrySchema>;

export const fetchDispatchLog = () =>
  request(
    '/dispatch',
    z.object({ dispatches: z.array(dispatchEntrySchema) }),
  );

export const recipientSchema = z.object({
  id: z.number(),
  tier: tierSchema,
  name: z.string(),
  channel: z.string(),
  target: z.string().nullable(),
  enabled: z.boolean(),
});

export type Recipient = z.infer<typeof recipientSchema>;

export const fetchRecipients = (tier?: string) =>
  request(
    `/recipients${tier ? `?tier=${encodeURIComponent(tier)}` : ''}`,
    z.object({ groups: z.array(recipientSchema) }),
  );

export const auditEntrySchema = z.object({
  id: z.number(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  subject: z.string().nullable(),
  detail: z.string().nullable(),
});

export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const fetchAudit = () =>
  request('/audit', z.object({ entries: z.array(auditEntrySchema) }));
