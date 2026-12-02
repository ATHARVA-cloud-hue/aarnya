import { z } from 'zod';
import { layerSchema, tierSchema } from './schema';
import { DataError } from './data';

/**
 * Schema for reference.json -- the sourced facts the pipeline emits from
 * pipeline/reference.py.
 *
 * Keeping these on the Python side and serialising them means there is exactly
 * one copy of every figure Aarnya shows, and each one travels with its
 * citation. Section 4 of the build brief: if a figure is not sourced and not
 * in the data, it does not go on screen.
 */

export const factSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.union([z.number(), z.string()]),
  unit: z.string().optional(),
  qualifier: z.string().optional(),
  error: z.number().optional(),
  year: z.number().optional(),
  note: z.string().optional(),
  source: z.string(),
});

export type Fact = z.infer<typeof factSchema>;

export const incidentSchema = z.object({
  incident_id: z.string(),
  date: z.string(),
  date_label: z.string(),
  place: z.string(),
  lat: z.number(),
  lon: z.number(),
  kind: z.string(),
  summary: z.string(),
  detail: z.string().optional(),
  source: z.string(),

  /** The cell containing the site, or null when it falls outside the grid. */
  cell_id: z.string().nullable(),
  in_grid: z.boolean(),
  nearest_cell: z.string().nullable(),
  nearest_cell_km: z.number().nullable(),
  nearest_cell_tier: tierSchema.nullable(),
  nearest_cell_exposure: z.number().nullable(),

  /**
   * Neighbourhood statistics. A leopard ranges kilometres, so the
   * neighbourhood is the right unit of analysis -- but the exact-cell figure
   * is carried alongside it so /timeline can show both and overclaim neither.
   */
  area_radius_km: z.number(),
  area_cells: z.number(),
  area_max_cell: z.string().nullable(),
  area_max_exposure: z.number().nullable(),
  area_max_tier: tierSchema.nullable(),
  area_mean_exposure: z.number().nullable(),
});

export type Incident = z.infer<typeof incidentSchema>;

export const triggerSchema = z.object({
  key: z.string(),
  code: z.string(),
  label: z.string(),
  status: z.enum(['live', 'pending']),
  rule: z.string(),
  detail: z.string(),
});

export type TriggerDef = z.infer<typeof triggerSchema>;

export const doctrineSchema = z.object({
  tier: tierSchema,
  label: z.string(),
  condition: z.string(),
  notify: z.string(),
  action: z.string(),
  recipients: z.array(z.string()),
  sends_message: z.boolean(),
});

export type Doctrine = z.infer<typeof doctrineSchema>;

export const referenceSchema = z.object({
  generated_at: z.string(),
  problem_statement: z.string(),
  core_thesis: z.string(),
  restraint_doctrine: z.string(),
  historical_note: z.string(),
  escalation_rule: z.string(),
  grid_extent: z.object({
    buffer_km: z.number(),
    documented_movement_km: z.number(),
    limitation: z.string(),
    detail: z.string(),
  }),
  facts: z.array(factSchema),
  incidents: z.array(incidentSchema),
  outreach: z.object({
    source: z.string(),
    sessions: z.array(
      z.object({
        n: z.number(),
        location: z.string(),
        audience: z.number(),
        date: z.string(),
      }),
    ),
  }),
  localities: z.array(
    z.object({
      name: z.string(),
      lat: z.number(),
      lon: z.number(),
      kind: z.string(),
    }),
  ),
  locality_precision_km: z.number(),
  layers: z.array(layerSchema),
  triggers: z.array(triggerSchema),
  tier_doctrine: z.array(doctrineSchema),
  message_templates: z.record(z.string(), z.string()),
  costs: z.array(
    z.object({
      item: z.string(),
      amount_inr: z.number(),
      label: z.string(),
      kind: z.string(),
      note: z.string().optional(),
    }),
  ),
  cost_lines: z.array(
    z.object({ item: z.string(), cost: z.string(), note: z.string() }),
  ),
  loop_stages: z.array(
    z.object({
      stage: z.number(),
      key: z.string(),
      label: z.string(),
      detail: z.string(),
      emphasis: z.boolean().optional(),
    }),
  ),
  ndvi_method_steps: z.array(
    z.object({ step: z.number(), label: z.string(), detail: z.string() }),
  ),
  sources: z.record(z.string(), z.string()),
});

export type Reference = z.infer<typeof referenceSchema>;

const BASE = import.meta.env.BASE_URL || '/';

export async function fetchReference(): Promise<Reference> {
  const url = `${BASE.replace(/\/$/, '')}/data/reference.json`;
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (cause) {
    throw new DataError(
      'Could not load reference.json.',
      cause instanceof Error ? cause.message : String(cause),
    );
  }
  if (!response.ok) {
    throw new DataError(
      `Could not load reference.json (HTTP ${response.status}).`,
      'Run the pipeline first: python pipeline/ingest.py --validate',
    );
  }
  const parsed = referenceSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new DataError(
      'reference.json does not match the expected schema.',
      parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    );
  }
  return parsed.data;
}

/** Look a sourced fact up by key. Returns null rather than throwing. */
export function fact(ref: Reference | undefined, key: string): Fact | null {
  return ref?.facts.find((f) => f.key === key) ?? null;
}

/** The display string for a fact: honours its qualifier ("47,000+"). */
export function factValue(f: Fact | null): string {
  if (!f) return '—';
  if (f.qualifier) return f.qualifier;
  if (typeof f.value === 'number') {
    return f.value.toLocaleString('en-IN');
  }
  return f.value;
}
