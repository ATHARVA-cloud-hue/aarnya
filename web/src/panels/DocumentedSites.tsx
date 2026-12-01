import { MapPin } from 'lucide-react';
import { cn } from '@/lib/cn';
import { dec, km } from '@/lib/format';
import { TIER_TEXT } from '@/lib/tiers';
import type { Incident } from '@/lib/reference';

/**
 * Documented interaction sites feed.
 *
 * Four events, all from the WCS two-year report. Each row states whether the
 * site falls inside the analysis grid, and -- for the two that do -- both the
 * exact-cell exposure and the worst cell within a leopard's nightly range.
 * Showing both is the point: the exact-cell match is weak, the neighbourhood
 * match is strong, and a leopard ranges kilometres rather than metres, so the
 * neighbourhood is the right unit of analysis. The full validation treatment
 * is on /timeline.
 */

interface Props {
  incidents: Incident[];
  gridLimitation: string;
  onSelect?: (cellId: string) => void;
}

export function DocumentedSites({
  incidents,
  gridLimitation,
  onSelect,
}: Props) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {/* All four events stay visible: two of them falling outside the grid
          is the finding, not an overflow to scroll past. */}
      <ul className="flex min-h-0 flex-1 flex-col gap-1">
        {incidents.map((incident) => (
          <li key={incident.incident_id} className="min-h-0 min-w-0 flex-1">
            <button
              type="button"
              disabled={!incident.cell_id}
              onClick={() =>
                incident.cell_id ? onSelect?.(incident.cell_id) : undefined
              }
              className={cn(
                'flex h-full w-full min-w-0 flex-col justify-center overflow-hidden border border-line px-2 py-0.5 text-left transition-colors',
                incident.cell_id
                  ? 'hover:border-line-2 hover:bg-panel-2/60'
                  : 'border-dashed cursor-default',
              )}
            >
              {/* `w-full`: Chromium shrink-wraps flex content inside a
                  <button>, so without it these rows size to max-content. */}
              <div className="flex w-full min-w-0 items-baseline gap-2">
                <MapPin
                  size={10}
                  className={cn(
                    'shrink-0 translate-y-px',
                    incident.in_grid ? 'text-muted' : 'text-dim/60',
                  )}
                  aria-hidden
                />
                <span className="num shrink-0 text-2xs text-dim">
                  {incident.date_label}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-text">
                  {incident.place}
                </span>
                {incident.in_grid ? (
                  <span className="num shrink-0 text-2xs text-muted">
                    {incident.cell_id}
                  </span>
                ) : (
                  <span className="shrink-0 text-2xs italic text-amber/90">
                    outside grid
                  </span>
                )}
              </div>

              <div className="mt-0.5 flex w-full min-w-0 items-baseline gap-2 truncate pl-[18px]">
                {incident.in_grid ? (
                  <>
                    <span className="text-2xs text-dim">
                      cell{' '}
                      <span
                        className={cn(
                          'num',
                          incident.nearest_cell_tier
                            ? TIER_TEXT[incident.nearest_cell_tier]
                            : 'text-muted',
                        )}
                      >
                        {dec(incident.nearest_cell_exposure, 1)}
                      </span>
                    </span>
                    <span className="text-2xs text-dim/60">·</span>
                    <span className="text-2xs text-dim">
                      {incident.area_radius_km} km max{' '}
                      <span
                        className={cn(
                          'num font-semibold',
                          incident.area_max_tier
                            ? TIER_TEXT[incident.area_max_tier]
                            : 'text-muted',
                        )}
                      >
                        {dec(incident.area_max_exposure, 1)}
                      </span>
                      {incident.area_max_cell ? (
                        <span className="num text-dim/70">
                          {' '}
                          {incident.area_max_cell}
                        </span>
                      ) : null}
                    </span>
                  </>
                ) : (
                  <span className="num text-2xs text-dim">
                    {km(incident.nearest_cell_km)} beyond the grid edge
                  </span>
                )}
              </div>
            </button>
          </li>
        ))}
      </ul>

      <div className="shrink-0 border-t border-line pt-1.5">
        <p className="text-2xs leading-snug text-amber/90">
          {gridLimitation}
        </p>
        <p className="mt-1 text-2xs leading-snug text-dim">
          A leopard ranges kilometres, so the neighbourhood — not the exact
          cell — is the right unit of analysis.
        </p>
      </div>
    </div>
  );
}
