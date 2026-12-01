import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { rankByExposure } from '@/lib/data';
import { dec, int, km, signed } from '@/lib/format';
import type { CellProps } from '@/lib/schema';
import { TIER_BAR, TIER_TEXT } from '@/lib/tiers';
import { TriggerChip } from '@/components/ui';

/**
 * "Where the squeeze is" -- the top cells by exposure as ranked bars.
 *
 * Each row carries the three things an officer needs to act: which cell, how
 * exposed it is, and which triggers actually fired. The H/P/R chips make the
 * pending feeds visible on every single row: only H can ever be lit today, so
 * the restraint is not a footnote, it is in the data.
 */

interface Props {
  cells: CellProps[];
  limit?: number;
  selected?: string | null;
  onSelect?: (cellId: string) => void;
}

export function SqueezeRanking({
  cells,
  limit = 7,
  selected,
  onSelect,
}: Props) {
  const top = useMemo(() => rankByExposure(cells, limit), [cells, limit]);
  const max = top[0]?.exposure ?? 100;

  if (top.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-dim">
        No cell has an exposure score.
      </div>
    );
  }

  return (
    <ol className="flex h-full min-h-0 flex-col justify-between gap-0.5">
      {top.map((cell, index) => {
        const isSelected = selected === cell.cell_id;
        return (
          <li key={cell.cell_id} className="min-h-0 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onSelect?.(cell.cell_id)}
              className={cn(
                'group flex h-full w-full flex-col justify-center border px-2 py-1 text-left transition-colors',
                isSelected
                  ? 'border-line-2 bg-panel-2'
                  : 'border-transparent hover:border-line hover:bg-panel-2/60',
              )}
            >
              {/* `w-full`: Chromium shrink-wraps flex content inside a
                  <button>, so without it these rows size to max-content. */}
              <div className="flex w-full min-w-0 items-baseline gap-2">
                <span className="num w-3 shrink-0 text-2xs text-dim">
                  {index + 1}
                </span>
                <span className="num shrink-0 text-xs font-semibold text-text">
                  {cell.cell_id}
                </span>
                <span
                  className={cn(
                    'shrink-0 text-2xs uppercase tracking-wider',
                    TIER_TEXT[cell.tier],
                  )}
                >
                  {cell.tier_label}
                </span>
                <span className="min-w-0 flex-1 truncate text-2xs text-dim">
                  {cell.nearest_locality ?? 'unnamed'}
                  {cell.nearest_locality_km != null ? (
                    <span className="num text-dim/70">
                      {' '}
                      · {km(cell.nearest_locality_km)}
                    </span>
                  ) : null}
                </span>
                <span className="num shrink-0 text-xs font-semibold text-text">
                  {dec(cell.exposure, 1)}
                </span>
              </div>

              <div className="mt-1 flex w-full min-w-0 items-center gap-2 pl-5">
                <div className="h-1.5 min-w-0 flex-1 bg-panel-3">
                  <div
                    className={cn('h-full', TIER_BAR[cell.tier])}
                    style={{
                      width: `${Math.max(2, ((cell.exposure ?? 0) / max) * 100)}%`,
                    }}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <TriggerChip
                    code="H"
                    state={cell.trigger_habitat}
                    title={
                      cell.trigger_habitat === null
                        ? 'Habitat: no NDVI measurement for this cell'
                        : cell.trigger_habitat
                          ? 'Habitat trigger fired (NDVI loss ≥ 0.05)'
                          : 'Habitat trigger not fired'
                    }
                  />
                  <TriggerChip
                    code="P"
                    state={cell.trigger_presence}
                    title="Camera presence: feed pending a data-sharing agreement"
                  />
                  <TriggerChip
                    code="R"
                    state={cell.trigger_reports}
                    title="Verified citizen reports: none on file"
                  />
                </div>
                <span className="num w-[62px] shrink-0 text-right text-2xs text-dim">
                  {signed(cell.ndvi_loss, 3)}
                </span>
                <span className="num w-[52px] shrink-0 text-right text-2xs text-dim">
                  {int(cell.people)}
                </span>
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
