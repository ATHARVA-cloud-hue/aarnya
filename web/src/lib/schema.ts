import { z } from 'zod';

/**
 * Runtime validation of everything the app loads (build brief section 11:
 * "runtime-validate API responses with Zod"). The same schemas cover the
 * bundled GeoJSON and the FastAPI responses, because the API serves the same
 * shapes the pipeline wrote.
 *
 * Nulls are modelled explicitly, never defaulted to 0: four cells have no
 * NDVI measurement and section 10 forbids coercing them.
 */

export const TIERS = ['green', 'yellow', 'orange', 'red'] as const;
export type Tier = (typeof TIERS)[number];
export const tierSchema = z.enum(TIERS);

/** A tri-state trigger: fired, not fired, or no data at all. */
const triggerSchema = z.boolean().nullable();

export const cellPropsSchema = z.object({
  cell_id: z.string(),
  grid_ref: z.string(),
  lon: z.number(),
  lat: z.number(),

  /** WorldPop mean persons per 100 m pixel. Null in two cells. */
  pop: z.number().nullable(),
  /** Persons per km^2 (pop x 100). */
  people: z.number().nullable(),
  /** Share of the cell under tree cover, 0-1. */
  forest: z.number().nullable(),
  /** Share of the cell built up, 0-1. */
  builtup: z.number().nullable(),
  /** Mean slope in degrees. */
  slope: z.number().nullable(),

  /** NDVI drop between dry seasons. Positive = greenness lost. Null = no data. */
  ndvi_loss: z.number().nullable(),
  ndvi_missing: z.boolean(),

  /** clamp(4 x forest x builtup, 0, 1). Peaks at a 50/50 mix. */
  interface: z.number().nullable(),
  /** 0-100 composite exposure score. */
  exposure: z.number().nullable(),
  /** True when a component was missing and the weights were renormalised. */
  exposure_partial: z.boolean(),
  exposure_rank: z.number().nullable(),
  /** 0-100 movement resistance for the connectivity surface. */
  resistance: z.number().nullable(),

  tier: tierSchema,
  tier_label: z.string(),

  trigger_habitat: triggerSchema,
  /** Pending feed: always null until the data-sharing agreement lands. */
  trigger_presence: triggerSchema,
  /** Pending feed: always null until verified reports exist. */
  trigger_reports: triggerSchema,

  nearest_locality: z.string().nullable(),
  nearest_locality_km: z.number().nullable(),
  nearest_incident: z.string().nullable(),
  nearest_incident_place: z.string().nullable(),
  nearest_incident_km: z.number().nullable(),

  /**
   * IN-SAMPLE FITTED VALUE from the habitat-loss driver model, on the NDVI
   * scale. This is what the model reproduces about loss that has ALREADY been
   * measured -- it is not a prediction of future loss, and the map layer that
   * renders it says so. Null for the 4 cells with no NDVI outcome.
   *
   * Optional in the schema so a grid built before the model ran still parses.
   */
  fitted_loss: z.number().nullable().optional(),
  /** 0-100 rank of that fitted value. A rank, never a probability. */
  driver_risk: z.number().nullable().optional(),

  /**
   * Position along the MODELLED least-cost route between the two forest
   * blocks, or null for a cell that is not on it. Modelled connectivity --
   * never a confirmed corridor.
   */
  corridor_rank: z.number().nullable().optional(),
  on_corridor: z.boolean().optional(),
});

export type CellProps = z.infer<typeof cellPropsSchema>;

const polygonSchema = z.object({
  type: z.literal('Polygon'),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))),
});

export const cellFeatureSchema = z.object({
  type: z.literal('Feature'),
  id: z.number(),
  geometry: polygonSchema,
  properties: cellPropsSchema,
});

export type CellFeature = z.infer<typeof cellFeatureSchema>;

export const cellCollectionSchema = z.object({
  type: z.literal('FeatureCollection'),
  name: z.string().optional(),
  bbox: z.array(z.number()).length(4).optional(),
  features: z.array(cellFeatureSchema),
});

export type CellCollection = z.infer<typeof cellCollectionSchema>;

// ---------------------------------------------------------------------------
// meta.json
// ---------------------------------------------------------------------------

const statsSchema = z.object({
  field: z.string(),
  count: z.number(),
  nulls: z.number(),
  min: z.number().optional(),
  max: z.number().optional(),
  mean: z.number().optional(),
  sum: z.number().optional(),
  p25: z.number().optional(),
  p50: z.number().optional(),
  p75: z.number().optional(),
  p95: z.number().optional(),
});

export type FieldStats = z.infer<typeof statsSchema>;

const binSchema = z.object({
  from: z.number(),
  to: z.number(),
  mid: z.number().optional(),
  count: z.number(),
});

export type HistogramBin = z.infer<typeof binSchema>;

export const layerStatusSchema = z.enum(['live', 'pending']);
export type LayerStatus = z.infer<typeof layerStatusSchema>;

export const layerSchema = z.object({
  key: z.string(),
  label: z.string(),
  status: layerStatusSchema,
  source: z.string(),
  detail: z.string().optional().nullable(),
  blocker: z.string().optional().nullable(),
  limitation: z.string().optional().nullable(),
  last_sync: z.string().optional().nullable(),
});

export type Layer = z.infer<typeof layerSchema>;

export const metaSchema = z.object({
  generated_at: z.string(),
  cell_count: z.number(),
  source_crs: z.string(),
  target_crs: z.string(),
  bbox: z.array(z.number()).length(4),
  centroid_bbox: z.array(z.number()).length(4).optional(),
  total_population: z.number(),
  stats: z.record(z.string(), statsSchema),
  histograms: z.record(z.string(), z.array(binSchema)),
  tier_counts: z.record(tierSchema, z.number()),
  tier_cutoffs: z.object({
    red: z.number(),
    orange: z.number(),
    yellow: z.number(),
    percentiles: z.object({
      red: z.number(),
      orange: z.number(),
      yellow: z.number(),
    }),
  }),
  thresholds: z.record(z.string(), z.number()),
  triggers: z.object({
    habitat: z.object({
      fired: z.number(),
      no_data: z.number(),
      threshold: z.number(),
    }),
    presence: z.object({
      fired: z.number().nullable(),
      status: z.string(),
    }),
    reports: z.object({
      fired: z.number().nullable(),
      status: z.string(),
    }),
  }),
  null_ndvi_cells: z.array(z.string()),
  /**
   * The cells with no NDVI measurement, with the evidence for why, read off
   * each cell's own attributes by the pipeline rather than asserted. Optional
   * so a grid written before this field existed still parses.
   */
  null_ndvi_detail: z
    .array(
      z.object({
        cell_id: z.string(),
        grid_ref: z.string(),
        lat: z.number(),
        lon: z.number(),
        forest: z.number().nullable(),
        builtup: z.number().nullable(),
        people: z.number().nullable(),
        nearest_locality: z.string().nullable(),
        nearest_locality_km: z.number().nullable(),
        reason: z.string(),
        evidence: z.string(),
      }),
    )
    .optional(),
  layers: z.array(layerSchema),
  escalation_rule: z.string(),
  baseline: z.string().optional(),
  grid_extent: z
    .object({
      buffer_km: z.number().nullable(),
      documented_movement_km: z.number(),
      limitation: z.string(),
      detail: z.string(),
    })
    .optional(),
  incident_neighbourhood_km: z.number().optional(),
});

export type Meta = z.infer<typeof metaSchema>;
