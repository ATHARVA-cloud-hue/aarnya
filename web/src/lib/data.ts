import {
  cellCollectionSchema,
  metaSchema,
  type CellCollection,
  type CellProps,
  type Meta,
  type Tier,
} from './schema';

/**
 * Data access.
 *
 * The processed GeoJSON and meta.json are served from /data and bundled into
 * the production build, so the app's core function never depends on the API
 * or on a live tile server (build brief section 11). The FastAPI service adds
 * the write path -- reports, alerts, dispatch, threshold tuning -- and the
 * read screens degrade gracefully when it is not running.
 *
 * Every payload is validated with Zod before it reaches a component, so a
 * malformed file surfaces as a clean error state instead of a crash deep in a
 * render.
 */

export class DataError extends Error {
  constructor(
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'DataError';
  }
}

const BASE = import.meta.env.BASE_URL || '/';

async function loadJson(path: string): Promise<unknown> {
  const url = `${BASE.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (cause) {
    throw new DataError(
      `Could not load ${path}.`,
      cause instanceof Error ? cause.message : String(cause),
    );
  }
  if (!response.ok) {
    throw new DataError(
      `Could not load ${path} (HTTP ${response.status}).`,
      'Run the pipeline first: python pipeline/ingest.py --validate',
    );
  }
  try {
    return (await response.json()) as unknown;
  } catch (cause) {
    throw new DataError(
      `${path} is not valid JSON.`,
      cause instanceof Error ? cause.message : String(cause),
    );
  }
}

export async function fetchCells(): Promise<CellCollection> {
  const raw = await loadJson('data/cells.geojson');
  const parsed = cellCollectionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new DataError(
      'cells.geojson does not match the expected schema.',
      parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    );
  }
  if (parsed.data.features.length === 0) {
    throw new DataError('cells.geojson contains no cells.');
  }
  return parsed.data;
}

export async function fetchMeta(): Promise<Meta> {
  const raw = await loadJson('data/meta.json');
  const parsed = metaSchema.safeParse(raw);
  if (!parsed.success) {
    throw new DataError(
      'meta.json does not match the expected schema.',
      parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    );
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Derived selectors. Pure functions over the loaded cells, so panels can be
// unit-tested without a map or a network.
// ---------------------------------------------------------------------------

/** Cells ranked by exposure, highest first. Unscored cells are excluded. */
export function rankByExposure(cells: CellProps[], limit?: number): CellProps[] {
  const scored = cells.filter(
    (c): c is CellProps & { exposure: number } => c.exposure != null,
  );
  scored.sort((a, b) => b.exposure - a.exposure);
  return limit == null ? scored : scored.slice(0, limit);
}

/** Cells ranked by measured habitat loss, highest first. */
export function rankByNdviLoss(cells: CellProps[], limit?: number): CellProps[] {
  const measured = cells.filter(
    (c): c is CellProps & { ndvi_loss: number } => c.ndvi_loss != null,
  );
  measured.sort((a, b) => b.ndvi_loss - a.ndvi_loss);
  return limit == null ? measured : measured.slice(0, limit);
}

export function countByTier(cells: CellProps[]): Record<Tier, number> {
  const counts: Record<Tier, number> = {
    green: 0,
    yellow: 0,
    orange: 0,
    red: 0,
  };
  for (const cell of cells) counts[cell.tier] += 1;
  return counts;
}

/** The densest cell by population, used in the KPI strip. */
export function densestCell(cells: CellProps[]): CellProps | null {
  let best: CellProps | null = null;
  for (const cell of cells) {
    if (cell.people == null) continue;
    if (best?.people == null || cell.people > best.people) best = cell;
  }
  return best;
}

export function sumPopulation(cells: CellProps[]): number {
  return cells.reduce((total, c) => total + (c.people ?? 0), 0);
}

/**
 * Scatter points for the interface chart: built-up on x, forest on y.
 * Cells missing either share cannot be plotted and are dropped rather than
 * placed at the origin, which would invent a data point at (0, 0).
 */
export interface ScatterPoint {
  x: number;
  y: number;
  tier: Tier;
  cell_id: string;
  exposure: number | null;
  interface: number | null;
  people: number | null;
}

export function interfaceScatter(cells: CellProps[]): ScatterPoint[] {
  const points: ScatterPoint[] = [];
  for (const c of cells) {
    if (c.forest == null || c.builtup == null) continue;
    points.push({
      x: c.builtup,
      y: c.forest,
      tier: c.tier,
      cell_id: c.cell_id,
      exposure: c.exposure,
      interface: c.interface,
      people: c.people,
    });
  }
  return points;
}
