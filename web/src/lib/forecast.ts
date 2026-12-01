import { z } from 'zod';
import { DataError } from './data';

/**
 * The habitat-loss driver model's published results.
 *
 * Written by `pipeline/model.py` into `web/public/data/forecast.json` and
 * asserted against `ingest.FORECAST_BASELINE` by the test suite. Nothing is
 * fitted in the browser: this module only reads and validates.
 *
 * The schema is deliberately strict about the honesty fields -- `status`,
 * `status_label`, the caveats and the cross-validation block are required, so
 * a bundle that dropped them would fail to load rather than render a
 * confident-looking forecast.
 */

const figure = z.number();

const varianceRowSchema = z.object({
  spec: z.enum(['explanatory', 'exogenous', 'spatial']),
  label: z.string(),
  r2: figure,
  adj_r2: figure,
  caveat: z.string().min(1),
});

const moranSchema = z.object({
  moran_i: figure,
  p: figure,
  reading: z.string().min(1),
});

const driverSchema = z.object({
  name: z.string(),
  label: z.string(),
  note: z.string(),
  source: z.string(),
  beta: figure,
  se: figure,
  p: figure,
  significant: z.boolean(),
  direction: z.string(),
});

const importanceSchema = z.object({
  name: z.string(),
  label: z.string(),
  importance: figure,
  std: figure,
});

const oddsSchema = z.object({
  name: z.string(),
  label: z.string(),
  odds_ratio: figure,
  p: figure,
  significant: z.boolean(),
});

const cvArmSchema = z.object({
  label: z.string(),
  r2: figure.nullable(),
  rmse: figure.nullable(),
  folds: z.number(),
});

export const forecastSchema = z.object({
  // The model must declare what it is. Anything else fails validation.
  status: z.literal('explanatory'),
  status_label: z.string().min(1),
  headline: z.string().min(1),

  n_cells_total: z.number(),
  n_cells_scored: z.number(),
  n_cells_dropped: z.number(),

  outcome: z.object({
    field: z.string(),
    window: z.string(),
    mean: figure,
    sd: figure,
    min: figure,
    max: figure,
    events: z.number(),
    event_share: figure,
    event_threshold: figure,
  }),

  variance_explained: z.array(varianceRowSchema).min(1),
  spatial_autocorrelation: z.object({
    outcome: moranSchema,
    residual_ols: moranSchema,
    residual_slx: moranSchema,
    permutations: z.number(),
  }),
  occurrence_model: z.object({
    question: z.string(),
    auc: figure,
    pseudo_r2: figure,
    events: z.number(),
    n: z.number(),
    odds: z.array(oddsSchema),
    reading: z.string(),
  }),
  drivers: z.array(driverSchema).min(1),
  importance: z.array(importanceSchema).min(1),
  importance_method: z.string().min(1),
  gb_in_sample_r2: figure,
  cross_validation: z.object({
    random: cvArmSchema,
    spatial: cvArmSchema,
    verdict: z.string().min(1),
  }),
  collinearity: z.object({
    rows: z.array(
      z.object({
        name: z.string(),
        label: z.string(),
        vif: figure,
        redundant: z.boolean(),
      }),
    ),
    redundant: z.array(z.string()),
    reading: z.string().min(1),
  }),
  pending_drivers: z.array(
    z.object({
      driver: z.string(),
      needs: z.string(),
      source: z.string(),
      status: z.literal('pending'),
    }),
  ),
  specs: z.object({
    explanatory: z.array(z.string()),
    exogenous: z.array(z.string()),
  }),
  method: z.object({
    weights: z.string(),
    estimators: z.string(),
    implementation: z.string(),
    seed: z.number(),
  }),
  what_would_make_it_predictive: z.array(z.string()).min(1),
});

export type Forecast = z.infer<typeof forecastSchema>;
export type Driver = z.infer<typeof driverSchema>;
export type Importance = z.infer<typeof importanceSchema>;
export type VarianceRow = z.infer<typeof varianceRowSchema>;

const BASE = import.meta.env.BASE_URL || '/';

export async function fetchForecast(): Promise<Forecast> {
  const url = `${BASE.replace(/\/$/, '')}/data/forecast.json`;
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (cause) {
    throw new DataError(
      'Could not load forecast.json.',
      cause instanceof Error ? cause.message : String(cause),
    );
  }
  if (!response.ok) {
    throw new DataError(
      `Could not load forecast.json (HTTP ${response.status}).`,
      'Run the driver model: python -m pipeline.model',
    );
  }
  const parsed = forecastSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new DataError(
      'forecast.json does not match the expected schema.',
      parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    );
  }
  return parsed.data;
}
