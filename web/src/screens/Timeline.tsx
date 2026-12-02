import { useState } from 'react';
import { CircleDashed, Clock, MapPin } from 'lucide-react';
import { cn } from '@/lib/cn';
import { CellMap } from '@/components/CellMap';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, StatusChip, TierChip } from '@/components/ui';
import { dec, int } from '@/lib/format';
import { describeDataError, useGrid } from '@/lib/queries';
import type { Incident } from '@/lib/reference';
import type { Tier } from '@/lib/schema';

/**
 * /timeline -- the four documented human-leopard interactions.
 *
 * Two findings govern this screen, and both are uncomfortable.
 *
 * 1. TWO OF THE FOUR EVENTS FALL OUTSIDE THE GRID. They are shown as
 *    out-of-grid with the distance, not quietly dropped. Omitting them would
 *    make the validation look cleaner than it is.
 *
 * 2. THE EXACT CELL IS THE WRONG UNIT. The two in-grid events land in cells
 *    with low exposure, while their 2 km neighbourhoods are high. Both
 *    figures are shown side by side on every event, and the screen does not
 *    claim exact-cell alignment. The defensible argument is the one about
 *    scale: a leopard ranges kilometres, so the neighbourhood is the right
 *    unit of analysis.
 *
 * Attack and compensation records would be the real test of this ranking.
 * They require an RTI application, so they appear as pending placeholders and
 * are never filled with plausible-looking numbers.
 */

/** Records that exist but are not held. Declared, never fabricated. */
const PENDING_RECORDS = [
  {
    label: 'Attack records',
    detail:
      'Date, location and severity of every recorded attack in the division. The only dataset that could test whether exposure ranking predicts harm.',
    route: 'RTI application to the Maharashtra Forest Department',
  },
  {
    label: 'Ex-gratia compensation records',
    detail:
      'Livestock and injury payouts by location and date. A proxy for incident density that reaches further back than any camera network.',
    route: 'RTI application to the Maharashtra Forest Department',
  },
];

export function Timeline() {
  const { data, isLoading, error, refetch } = useGrid();
  const [selected, setSelected] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="p-gap">
        <Loading label="Loading the incident record" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="p-gap">
        <Failed
          label="The incident record could not be loaded."
          detail={describeDataError(error)}
          onRetry={refetch}
        />
      </div>
    );
  }

  const { reference, meta } = data;
  const incidents = reference.incidents;
  const inGrid = incidents.filter((i) => i.in_grid);
  const active =
    incidents.find((i) => i.incident_id === selected) ?? incidents[0]!;

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- the extent limitation, verbatim, above everything ---- */}
      <div
        className="flex shrink-0 items-center gap-3 border border-amber/45 bg-amber/5 px-3 py-2"
        data-testid="extent-limitation"
      >
        <Clock size={14} className="shrink-0 text-amber" aria-hidden />
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-amber">
          Incident history
        </h1>
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          {meta.grid_extent?.limitation ?? reference.grid_extent.limitation}
        </p>
        <span className="num shrink-0 text-2xs text-dim">
          {int(incidents.length)} documented · {int(inGrid.length)} in grid
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.78fr)] gap-gap">
        {/* column 1: the four events */}
        <Panel
          title="Documented interactions"
          bodyClassName="min-h-0 p-2.5"
          aside={
            <>
              <span className="num">2023–2024</span>
              <StatusChip status="live" />
            </>
          }
        >
          <ErrorBoundary label="Incidents" compact>
            <ul className="flex h-full min-h-0 flex-col gap-1 overflow-y-auto pr-0.5">
              {incidents.map((incident) => (
                <IncidentCard
                  key={incident.incident_id}
                  incident={incident}
                  active={incident.incident_id === active.incident_id}
                  onSelect={() => setSelected(incident.incident_id)}
                />
              ))}
            </ul>
          </ErrorBoundary>
        </Panel>

        {/* column 2: the map, with out-of-grid sites drawn hollow */}
        <Panel
          title="Where they happened"
          flush
          aside={
            <span className="flex items-center gap-2 text-2xs text-dim">
              <span className="flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full bg-[#273528]"
                  aria-hidden
                />
                in grid
              </span>
              <span className="flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full border border-[#273528] opacity-50"
                  aria-hidden
                />
                outside
              </span>
            </span>
          }
        >
          <ErrorBoundary label="Incident map" compact>
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1">
                <CellMap
                  cells={data.collection}
                  incidents={incidents}
                  theme="tier"
                  showSites
                  selected={active.cell_id ?? active.nearest_cell}
                  highlight={
                    active.area_max_cell ? [active.area_max_cell] : undefined
                  }
                />
              </div>
              <div className="shrink-0 border-t border-line p-2">
                <p className="text-2xs leading-snug text-muted">
                  Hollow markers are the two events outside the grid extent.
                  They are plotted at their real coordinates so the gap between
                  the record and the register is visible on the map, not only
                  in the text.
                </p>
              </div>
            </div>
          </ErrorBoundary>
        </Panel>

        {/* column 3: what the comparison means, then the pending records */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="Reading the two figures"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
          >
            <ErrorBoundary label="Validation note" compact>
              <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-0.5">
                <p className="text-2xs leading-relaxed text-muted">
                  Every event above carries two exposure figures, and they
                  disagree. The{' '}
                  <span className="text-text">exact cell</span> is the 1 km
                  square the coordinate falls in. The{' '}
                  <span className="text-text">
                    {dec(reference.incidents[0]?.area_radius_km ?? 2, 0)} km
                    neighbourhood
                  </span>{' '}
                  is the highest-exposure cell within that radius.
                </p>

                <div className="border border-line-2 bg-panel-2/60 px-2 py-1.5">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
                    What Aarnya does not claim
                  </div>
                  <p className="mt-0.5 text-2xs leading-relaxed text-muted">
                    That these events happened in the cells it ranks highest.
                    They did not. The Aarey coordinate sits in a 98%-forest
                    interior cell scoring{' '}
                    <span className="num text-text">
                      {dec(
                        inGrid.find((i) => i.place.includes('Aarey'))
                          ?.nearest_cell_exposure ?? 0,
                        1,
                      )}
                    </span>
                    , because almost nobody lives in that square.
                  </p>
                </div>

                <div className="border border-forest/35 bg-forest/5 px-2 py-1.5">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-forest">
                    What it does claim
                  </div>
                  <p className="mt-0.5 text-2xs leading-relaxed text-muted">
                    That the neighbourhoods around these events are ranked
                    high. A leopard ranges kilometres, so the neighbourhood —
                    not the exact cell — is the right unit of analysis. With
                    four events the comparison is an illustration, not a
                    validation; it would take the attack records below to make
                    it one.
                  </p>
                </div>

                <p className="text-2xs leading-relaxed text-dim">
                  {reference.grid_extent.detail}
                </p>
              </div>
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Records not held"
            bodyClassName="p-2.5"
            className="shrink-0"
            aside={<StatusChip status="pending" />}
          >
            <ErrorBoundary label="Pending records" compact>
              <ul className="space-y-1.5">
                {PENDING_RECORDS.map((record) => (
                  <li key={record.label} className="flex w-full min-w-0 gap-2">
                    <CircleDashed
                      size={12}
                      className="mt-0.5 shrink-0 text-amber"
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex w-full min-w-0 items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-xs text-text">
                          {record.label}
                        </span>
                        <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
                          pending
                        </span>
                      </div>
                      <p className="text-2xs leading-snug text-muted">
                        {record.detail}
                      </p>
                      <div className="text-2xs italic leading-snug text-dim">
                        {record.route}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-2xs leading-snug text-dim">
                These rows stay empty until the applications are answered. A
                plausible-looking incident count would make this screen more
                convincing and less true.
              </p>
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function IncidentCard({
  incident,
  active,
  onSelect,
}: {
  incident: Incident;
  active: boolean;
  onSelect: () => void;
}) {
  const exact = incident.nearest_cell_exposure;
  const area = incident.area_max_exposure;

  return (
    <li className="min-w-0 shrink-0">
      <button
        type="button"
        onClick={onSelect}
        data-testid="incident-card"
        className={cn(
          'w-full min-w-0 border px-2 py-1.5 text-left transition-colors',
          active
            ? 'border-line-2 bg-panel-3'
            : 'border-line bg-panel-2/40 hover:bg-panel-2',
        )}
      >
        <div className="flex w-full min-w-0 items-baseline gap-2">
          <span className="num shrink-0 text-2xs text-dim">
            {incident.date_label}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-text">
            {incident.place}
          </span>
          {incident.in_grid ? (
            <span className="chip shrink-0 border-forest/45 bg-forest/10 text-forest">
              in grid
            </span>
          ) : (
            <span
              className="chip shrink-0 border-amber/50 bg-amber/10 text-amber"
              data-testid="out-of-grid"
            >
              out of grid · {dec(incident.nearest_cell_km, 2)} km
            </span>
          )}
        </div>

        <p className="mt-0.5 text-2xs leading-snug text-muted">
          {incident.summary}
        </p>

        {/* The dual figures, side by side, never collapsed into one. */}
        <div className="mt-1 grid w-full min-w-0 grid-cols-2 gap-1.5">
          <Figure
            label="Exact cell"
            cell={incident.nearest_cell}
            value={exact}
            tier={incident.nearest_cell_tier as Tier | null}
            note={
              incident.in_grid
                ? 'the 1 km square the coordinate falls in'
                : `nearest cell, ${dec(incident.nearest_cell_km, 2)} km away`
            }
          />
          <Figure
            label={`${dec(incident.area_radius_km, 0)} km neighbourhood`}
            cell={incident.area_max_cell}
            value={area}
            tier={incident.area_max_tier as Tier | null}
            note={`highest of ${int(incident.area_cells)} cells within range`}
            strong
          />
        </div>

        <div className="mt-1 flex w-full min-w-0 items-center gap-1 text-2xs text-dim">
          <MapPin size={9} className="shrink-0" aria-hidden />
          <span className="num shrink-0">
            {dec(incident.lat, 3)}°N {dec(incident.lon, 3)}°E
          </span>
          <span className="min-w-0 flex-1 truncate italic">
            {incident.source}
          </span>
        </div>
      </button>
    </li>
  );
}

function Figure({
  label,
  cell,
  value,
  tier,
  note,
  strong,
}: {
  label: string;
  cell: string | null;
  value: number | null;
  tier: Tier | null;
  note: string;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        'min-w-0 border px-1.5 py-1',
        strong ? 'border-line-2 bg-panel-2' : 'border-line',
      )}
    >
      <div className="truncate text-2xs uppercase tracking-wider text-dim">
        {label}
      </div>
      <div className="mt-0.5 flex w-full min-w-0 items-baseline gap-1.5">
        <span
          className={cn(
            'num shrink-0 text-sm font-semibold',
            strong ? 'text-text' : 'text-muted',
          )}
        >
          {dec(value, 1)}
        </span>
        <span className="num min-w-0 flex-1 truncate text-2xs text-dim">
          {cell ?? '—'}
        </span>
        {tier ? <TierChip tier={tier} /> : null}
      </div>
      <div className="truncate text-2xs text-dim" title={note}>
        {note}
      </div>
    </div>
  );
}
