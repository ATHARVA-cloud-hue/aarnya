import { cn } from '@/lib/cn';
import { TierChip } from '@/components/ui';
import { dec, int, pct } from '@/lib/format';
import type { CellProps } from '@/lib/schema';

/**
 * The cells with the greatest measured loss, ranked.
 *
 * Deliberately ranked on `ndvi_loss` alone, not on exposure. This is the
 * measurement screen: a cell can top this table and still be a low-priority
 * cell because nobody lives near it. Keeping the two rankings separate is
 * what lets an officer see that the habitat signal and the risk tier are
 * different questions.
 */

interface Props {
  cells: CellProps[];
  threshold: number;
  selected: string | null;
  onSelect: (cell: CellProps) => void;
}

export function LossRanking({ cells, threshold, selected, onSelect }: Props) {
  const max = cells[0]?.ndvi_loss ?? 0.13;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/*
        The tier track is wide enough for the longest chip ("Elevated"): a
        narrower track lets the chip spill left over the forest figure, which
        is a collision the layout checker cannot see because nothing clips.
      */}
      <div className="grid shrink-0 grid-cols-[34px_minmax(0,1fr)_58px_42px_72px] gap-2 border-b border-line px-2 pb-1 text-2xs uppercase tracking-wider text-dim">
        <span>Cell</span>
        <span>Measured loss</span>
        <span className="text-right">NDVI</span>
        <span className="text-right">Forest</span>
        <span className="text-right">Tier</span>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto">
        {cells.map((cell, index) => {
          const loss = cell.ndvi_loss ?? 0;
          const fires = loss >= threshold;
          const active = selected === cell.cell_id;
          return (
            <li key={cell.cell_id}>
              <button
                type="button"
                onClick={() => onSelect(cell)}
                className={cn(
                  'grid w-full min-w-0 grid-cols-[34px_minmax(0,1fr)_58px_42px_72px] items-center gap-2 border-b border-line/60 px-2 py-1 text-left transition-colors',
                  active ? 'bg-panel-3' : 'hover:bg-panel-2',
                )}
              >
                <span className="num min-w-0 truncate text-2xs text-text">
                  {cell.cell_id}
                </span>

                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="h-1.5 min-w-0 flex-1 bg-panel-3">
                    <span
                      className={cn(
                        'block h-full',
                        fires ? 'bg-tier-red' : 'bg-amber/70',
                      )}
                      style={{
                        width: `${Math.max(2, (loss / max) * 100)}%`,
                      }}
                    />
                  </span>
                  <span
                    className="w-[72px] shrink-0 truncate text-2xs text-dim"
                    title={cell.nearest_locality ?? 'unnamed'}
                  >
                    {cell.nearest_locality ?? '—'}
                  </span>
                  <span className="num w-3 shrink-0 text-right text-2xs text-dim/70">
                    {index + 1}
                  </span>
                </span>

                <span
                  className={cn(
                    'num text-right text-2xs',
                    fires ? 'font-semibold text-tier-red' : 'text-amber',
                  )}
                >
                  +{dec(loss, 4)}
                </span>
                <span className="num text-right text-2xs text-muted">
                  {pct(cell.forest, 0)}
                </span>
                <span className="flex justify-end">
                  <TierChip tier={cell.tier} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <p className="shrink-0 border-t border-line px-2 pt-1.5 text-2xs leading-snug text-dim">
        Ranked by measured NDVI loss, not by exposure.{' '}
        <span className="text-tier-red">Red</span> rows cross the{' '}
        {dec(threshold, 2)} trigger — {int(cells.filter((c) => (c.ndvi_loss ?? 0) >= threshold).length)}{' '}
        of the {int(cells.length)} shown. A cell can lead this table and still
        rank low for risk if few people live beside it.
      </p>
    </div>
  );
}
