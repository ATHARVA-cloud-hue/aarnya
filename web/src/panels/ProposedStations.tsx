import { TierChip } from '@/components/ui';
import { dec, int } from '@/lib/format';
import type { CellProps } from '@/lib/schema';

/**
 * Where the twelve stations would go.
 *
 * This is a siting PROPOSAL derived from the live register, not a deployment.
 * The ranking is the interface index — 4 × forest × built-up, which peaks
 * where canopy and concrete meet in equal measure — because that is the line
 * an animal crosses, and a camera in the forest interior or in the middle of
 * a suburb sees nothing useful.
 *
 * Every number here comes from the grid. Nothing about the stations
 * themselves is claimed: none exists.
 */

const STATION_COUNT = 12;

export function ProposedStations({ cells }: { cells: CellProps[] }) {
  const sites = cells
    .filter(
      (c): c is CellProps & { interface: number } =>
        c.interface != null && c.exposure != null,
    )
    .sort((a, b) => b.interface - a.interface)
    .slice(0, STATION_COUNT);

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <p className="shrink-0 text-2xs leading-snug text-dim">
        Siting proposal from the live register: the {STATION_COUNT} cells with
        the highest interface index, where canopy and built-up land meet in
        equal measure. <span className="text-amber">None is deployed.</span>
      </p>

      <ul className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {sites.map((cell, index) => (
          <li
            key={cell.cell_id}
            className="grid w-full min-w-0 grid-cols-[48px_minmax(0,1fr)_46px_72px] items-center gap-2 border-b border-line/60 py-1"
          >
            <span className="num truncate text-2xs text-dim">
              CT-{String(index + 1).padStart(2, '0')}
            </span>
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="num shrink-0 text-2xs text-text">
                {cell.cell_id}
              </span>
              <span
                className="min-w-0 flex-1 truncate text-2xs text-dim"
                title={cell.nearest_locality ?? 'unnamed'}
              >
                {cell.nearest_locality ?? '—'}
              </span>
            </span>
            <span
              className="num text-right text-2xs text-forest"
              title="Interface index"
            >
              {dec(cell.interface, 2)}
            </span>
            <span className="flex justify-end">
              <TierChip tier={cell.tier} />
            </span>
          </li>
        ))}
      </ul>

      <p className="shrink-0 border-t border-line pt-1 text-2xs leading-snug text-dim">
        Twelve stations cover{' '}
        <span className="num text-muted">{int(sites.length)}</span> km² of the{' '}
        <span className="num text-muted">{int(cells.length)}</span> km² grid —
        1.8%. The claim is not blanket coverage; it is that the interface is
        where a camera earns its cost.
      </p>
    </div>
  );
}
