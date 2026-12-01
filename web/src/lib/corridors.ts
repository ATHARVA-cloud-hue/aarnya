import { z } from 'zod';
import { DataError } from './data';

/**
 * The modelled-connectivity bundle, written by `pipeline/corridors.py`.
 *
 * The schema is strict about the honesty fields. `status` must be the literal
 * `"modelled"`, and `claim`, `not_claimed` and `barrier_caveat` are all
 * required, so a bundle that dropped its caveats would fail to load rather
 * than render as a confirmed corridor.
 */

const gapCellSchema = z.object({
  cell_id: z.string(),
  rank: z.number(),
  lat: z.number(),
  lon: z.number(),
  resistance: z.number().nullable(),
  forest: z.number().nullable(),
  builtup: z.number().nullable(),
  slope: z.number().nullable(),
  tier: z.string(),
  nearest_locality: z.string().nullable(),
  low_resistance: z.boolean(),
});

export const corridorSchema = z.object({
  status: z.literal('modelled'),
  status_label: z.string().min(1),
  claim: z.string().min(1),
  not_claimed: z.string().min(1),
  formula: z.string(),
  weights: z.object({
    builtup: z.number(),
    forest_absent: z.number(),
    slope: z.number(),
  }),
  blocks: z.array(
    z.object({
      label: z.string(),
      cells: z.number(),
      mean_lat: z.number(),
    }),
  ),
  block_rule: z.string(),
  separation_sensitivity: z.array(
    z.object({
      threshold: z.number(),
      blocks: z.number(),
      sizes: z.array(z.number()),
      separated: z.boolean(),
    }),
  ),
  separation_note: z.string().min(1),
  method: z.string(),
  path_cells: z.array(z.string()),
  path_length_km: z.number(),
  path_cost: z.number(),
  gap_cells: z.array(gapCellSchema),
  gap_count: z.number(),
  narrowest: gapCellSchema.nullable(),
  low_resistance_cutoff: z.number(),
  low_resistance_pct: z.number(),
  resistance_stats: z.object({
    min: z.number(),
    max: z.number(),
    mean: z.number(),
    measured: z.number(),
    unmeasured: z.number(),
  }),
  missing_barriers: z.array(
    z.object({
      name: z.string(),
      effect: z.string(),
      status: z.literal('pending'),
      source: z.string(),
    }),
  ),
  barrier_caveat: z.string().min(1),
  what_would_verify_it: z.array(z.string()).min(1),
});

export type Corridors = z.infer<typeof corridorSchema>;
export type GapCell = z.infer<typeof gapCellSchema>;

const BASE = import.meta.env.BASE_URL || '/';

export async function fetchCorridors(): Promise<Corridors> {
  const url = `${BASE.replace(/\/$/, '')}/data/corridors.json`;
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (cause) {
    throw new DataError(
      'Could not load corridors.json.',
      cause instanceof Error ? cause.message : String(cause),
    );
  }
  if (!response.ok) {
    throw new DataError(
      `Could not load corridors.json (HTTP ${response.status}).`,
      'Run the connectivity model: python -m pipeline.corridors',
    );
  }
  const parsed = corridorSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new DataError(
      'corridors.json does not match the expected schema.',
      parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    );
  }
  return parsed.data;
}
