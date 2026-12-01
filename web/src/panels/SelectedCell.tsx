import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { coord, dec, int, km, pct, signed } from '@/lib/format';
import type { CellProps } from '@/lib/schema';
import { TIER_CHIP } from '@/lib/tiers';
import { TriggerChip } from '@/components/ui';

/**
 * Compact detail card for the clicked cell, drawn over the map.
 *
 * It sits as an overlay rather than taking a column, so selecting a cell
 * never reflows the screen and no panel is left half-empty when nothing is
 * selected. The full attribute profile and the per-cell mini-map belong to
 * the register's detail drawer (/register).
 */

interface Props {
  cell: CellProps;
  onClose: () => void;
}

export function SelectedCell({ cell, onClose }: Props) {
  const rows: { label: string; value: string; muted?: boolean }[] = [
    { label: 'Exposure', value: `${dec(cell.exposure, 1)} / 100` },
    {
      label: 'Rank',
      value: cell.exposure_rank != null ? `#${cell.exposure_rank}` : 'no data',
    },
    { label: 'Interface', value: dec(cell.interface, 3) },
    {
      label: 'NDVI change',
      value: cell.ndvi_loss == null ? 'no data' : signed(cell.ndvi_loss, 4),
      muted: cell.ndvi_loss == null,
    },
    { label: 'Forest', value: pct(cell.forest) },
    { label: 'Built-up', value: pct(cell.builtup) },
    { label: 'People / km²', value: int(cell.people) },
    { label: 'Slope', value: `${dec(cell.slope, 1)}°` },
  ];

  return (
    <div className="absolute bottom-2 left-2 right-2 z-10 border border-line-2 bg-bg/97 p-2">
      <div className="flex items-baseline gap-2">
        <span className="num text-sm font-semibold text-text">
          {cell.cell_id}
        </span>
        <span className={cn('chip shrink-0', TIER_CHIP[cell.tier])}>
          {cell.tier_label}
        </span>
        <span className="num min-w-0 flex-1 truncate text-2xs text-dim">
          {coord(cell.lon, cell.lat)} · grid {cell.grid_ref}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Clear selection"
          className="shrink-0 text-dim hover:text-text"
        >
          <X size={12} aria-hidden />
        </button>
      </div>

      <dl className="mt-1.5 grid grid-cols-4 gap-x-2.5 gap-y-1">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className="truncate text-2xs uppercase tracking-wider text-dim/80">
              {row.label}
            </dt>
            <dd
              className={cn(
                'num truncate text-xs',
                row.muted ? 'italic text-dim' : 'font-medium text-text',
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-1.5 flex items-center gap-2 border-t border-line pt-1.5">
        <span className="text-2xs uppercase tracking-wider text-dim">
          Triggers
        </span>
        <TriggerChip code="H" state={cell.trigger_habitat} />
        <TriggerChip code="P" state={cell.trigger_presence} />
        <TriggerChip code="R" state={cell.trigger_reports} />
        {cell.exposure_partial ? (
          <span className="text-2xs italic text-amber/90">
            partial score · no NDVI measurement
          </span>
        ) : null}
        <span className="num ml-auto min-w-0 truncate text-2xs text-dim">
          {cell.nearest_locality ? (
            <>
              near {cell.nearest_locality} · {km(cell.nearest_locality_km)}
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}
