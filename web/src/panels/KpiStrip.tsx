import { cn } from '@/lib/cn';
import { compact, dec, int } from '@/lib/format';
import { densestCell } from '@/lib/data';
import type { CellProps, Meta } from '@/lib/schema';
import { fact, factValue, type Reference } from '@/lib/reference';

/**
 * KPI strip, per build brief section 8.1.
 *
 * Each tile carries its provenance in the sub-label: either "measured" (from
 * the register spine) or a short citation (from the WCS report or Surve et al.
 * 2022). Section 4 of the brief is explicit -- a figure that is neither
 * sourced nor in the data does not go on screen, so nothing here is
 * unattributed.
 */

interface Props {
  cells: CellProps[];
  meta: Meta;
  reference: Reference;
}

interface Tile {
  label: string;
  value: string;
  unit?: string;
  note: string;
  tone?: 'default' | 'forest' | 'amber' | 'red';
}

export function KpiStrip({ cells, meta, reference }: Props) {
  const densest = densestCell(cells);
  const leopards = fact(reference, 'sgnp_adults_2024');
  const density = fact(reference, 'density');
  const cubs = fact(reference, 'sgnp_cubs_2024');

  const tiles: Tile[] = [
    {
      label: 'Adult leopards, SGNP',
      value: factValue(leopards),
      unit: cubs ? `+${factValue(cubs)} cubs` : undefined,
      note: '2024 census · WCS-India',
    },
    {
      label: 'Leopard density',
      value: density ? dec(Number(density.value), 2) : '—',
      unit: 'per 100 km²',
      note: density?.error
        ? `± ${dec(density.error, 2)} · Surve et al. 2022`
        : 'Surve et al. 2022',
    },
    {
      label: 'Register cells',
      value: int(meta.cell_count),
      unit: '× 1 km²',
      note: 'measured · EPSG:4326',
    },
    {
      label: 'People in grid',
      value: compact(meta.total_population),
      unit: 'residents',
      note: 'measured · WorldPop 2020',
    },
    {
      label: 'Densest cell',
      value: int(densest?.people ?? null),
      unit: 'per km²',
      note: densest ? `measured · ${densest.cell_id}` : 'measured',
      tone: 'amber',
    },
    {
      label: 'Priority cells',
      value: int(meta.tier_counts.red ?? 0),
      unit: `≥ ${dec(meta.tier_cutoffs.red, 1)} exposure`,
      note: `measured · ${meta.tier_cutoffs.percentiles.red}th percentile`,
      tone: 'red',
    },
    {
      label: 'Habitat alerts',
      value: int(meta.triggers.habitat.fired),
      unit: `NDVI ≥ ${dec(meta.triggers.habitat.threshold, 2)}`,
      note: `measured · ${meta.triggers.habitat.no_data} cells no data`,
      tone: 'amber',
    },
  ];

  return (
    <div className="grid grid-cols-7 gap-px border border-line bg-line">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="min-w-0 bg-panel px-2.5 py-1.5"
        >
          <div className="truncate text-2xs uppercase tracking-[0.08em] text-dim">
            {tile.label}
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span
              className={cn(
                'num shrink-0 text-2xl font-semibold leading-none',
                tile.tone === 'red'
                  ? 'text-tier-red'
                  : tile.tone === 'amber'
                    ? 'text-amber'
                    : tile.tone === 'forest'
                      ? 'text-forest'
                      : 'text-text',
              )}
            >
              {tile.value}
            </span>
            {tile.unit ? (
              <span className="num min-w-0 truncate text-2xs leading-none text-muted">
                {tile.unit}
              </span>
            ) : null}
          </div>
          <div
            className="mt-1 truncate text-2xs leading-none text-dim/80"
            title={tile.note}
          >
            {tile.note}
          </div>
        </div>
      ))}
    </div>
  );
}
