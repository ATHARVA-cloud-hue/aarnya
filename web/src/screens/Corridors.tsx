import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Route as RouteIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { CellMap, THEMES } from '@/components/CellMap';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, Stat, StatusChip } from '@/components/ui';
import { dec, int, pct } from '@/lib/format';
import { describeDataError, useCorridors, useGrid } from '@/lib/queries';
import type { CellProps } from '@/lib/schema';

/**
 * /corridors -- modelled connectivity between the two forest blocks.
 *
 * The honesty line on this screen is sharp and narrow. Aarnya may say:
 *
 *     "These cells are modelled as the lowest-resistance route."
 *
 * It may NOT say:
 *
 *     "This is a leopard corridor."
 *
 * The second claim requires movement data nobody here has. So the layer, the
 * panel titles and the route list are all labelled "modelled connectivity,
 * not field-verified", and the two barriers that are missing from the
 * surface — a national highway and a railway — are stated beside the result
 * rather than below it.
 */

export function Corridors() {
  const grid = useGrid();
  const corridors = useCorridors();
  const [selected, setSelected] = useState<CellProps | null>(null);

  const theme = useMemo(() => THEMES.find((t) => t.key === 'resistance')!, []);

  const isLoading = grid.isLoading || corridors.isLoading;
  const error = grid.error ?? (corridors.error as Error | null);

  if (isLoading) {
    return (
      <div className="p-gap">
        <Loading label="Loading the resistance surface" />
      </div>
    );
  }
  if (error || !grid.data || !corridors.data) {
    return (
      <div className="p-gap">
        <Failed
          label="The connectivity model output could not be loaded."
          detail={
            error
              ? describeDataError(error)
              : 'Run the connectivity model: python -m pipeline.corridors'
          }
          onRetry={() => {
            grid.refetch();
            void corridors.refetch();
          }}
        />
      </div>
    );
  }

  const model = corridors.data;
  const stats = model.resistance_stats;
  const onRoute = new Set(model.path_cells);

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- the claim and the non-claim, together ---- */}
      <div
        className="flex shrink-0 items-start gap-3 border border-amber/45 bg-amber/5 px-3 py-2"
        data-testid="corridors-status"
      >
        <RouteIcon size={14} className="mt-px shrink-0 text-amber" aria-hidden />
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-amber">
          Connectivity
        </h1>
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-snug text-text">
            <span className="text-forest">What this says: </span>
            {model.claim}
          </p>
          <p className="mt-0.5 text-xs leading-snug text-text">
            <span className="text-tier-red">What it does not say: </span>
            {model.not_claimed}
          </p>
        </div>
        <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
          {model.status_label}
        </span>
      </div>

      {/* ---- the route in numbers ---- */}
      <div className="grid shrink-0 grid-cols-5 gap-gap">
        <Figure
          label="Route length"
          value={`${dec(model.path_length_km, 1)} km`}
          note={`${model.path_cells.length} cells, block to block`}
        />
        <Figure
          label="Cells in the gap"
          value={int(model.gap_count)}
          note="outside both forest blocks — the exposed stretch"
          tone="amber"
        />
        <Figure
          label="Narrowest point"
          value={model.narrowest?.cell_id ?? '—'}
          note={
            model.narrowest
              ? `resistance ${dec(model.narrowest.resistance, 1)} · ${model.narrowest.nearest_locality ?? 'unnamed'}`
              : 'no gap cell'
          }
          tone="forest"
        />
        <Figure
          label="Resistance range"
          value={`${dec(stats.min, 0)}–${dec(stats.max, 0)}`}
          note={`mean ${dec(stats.mean, 1)} across ${int(stats.measured)} cells`}
        />
        <Figure
          label="Barriers missing"
          value={int(model.missing_barriers.length)}
          note="highway and railway, not in the surface"
          tone="red"
        />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_380px_minmax(0,0.82fr)] gap-gap xl:grid-cols-[minmax(0,1fr)_420px_minmax(0,0.85fr)]">
        {/* column 1: the surface */}
        <Panel
          title="Movement resistance surface"
          flush
          aside={
            selected ? (
              <span className="num">
                {selected.cell_id} · {dec(selected.resistance, 1)}
                {selected.on_corridor ? ' · on route' : ''}
              </span>
            ) : (
              <span>low = permeable</span>
            )
          }
        >
          <ErrorBoundary label="Resistance map" compact>
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1">
                <CellMap
                  cells={grid.data.collection}
                  incidents={grid.data.reference.incidents}
                  theme="resistance"
                  highlight={model.path_cells}
                  selected={selected?.cell_id ?? null}
                  onSelect={setSelected}
                  showSites={false}
                />
              </div>
              <div className="shrink-0 border-t border-line p-2">
                <div className="flex gap-px">
                  {theme.stops.map((stop) => (
                    <div key={stop.label} className="min-w-0 flex-1">
                      <div
                        className="h-2.5 w-full"
                        style={{ backgroundColor: stop.color }}
                        aria-hidden
                      />
                      <div className="num mt-0.5 truncate text-center text-2xs text-dim">
                        {stop.label}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-2xs leading-snug text-amber">
                  {theme.unit}. The outlined cells are the modelled route.
                </p>
                <p className="mt-0.5 num text-2xs leading-snug text-dim">
                  {model.formula}
                </p>
              </div>
            </div>
          </ErrorBoundary>
        </Panel>

        {/* column 2: the route, cell by cell */}
        <Panel
          title="The gap · cell by cell"
          bodyClassName="min-h-0 p-2.5"
          aside={<StatusChip status="pending" />}
        >
          <ErrorBoundary label="Gap cells" compact>
            <div className="flex h-full min-h-0 flex-col gap-1.5">
              <p className="shrink-0 text-2xs leading-snug text-muted">
                The stretch of the modelled route that lies outside both
                forest blocks. These are the cells where a crossing animal is
                in open country — and where a new approval would close the
                route.
              </p>

              <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
                {model.gap_cells.map((gap) => (
                  <li
                    key={gap.cell_id}
                    className={cn(
                      'min-w-0 border px-2 py-1.5',
                      gap.cell_id === model.narrowest?.cell_id
                        ? 'border-forest/50 bg-forest/5'
                        : 'border-line bg-panel-2/40',
                    )}
                  >
                    <div className="flex w-full min-w-0 items-baseline gap-2">
                      <span className="num shrink-0 text-2xs text-dim">
                        {gap.rank}
                      </span>
                      <span className="num shrink-0 text-xs text-text">
                        {gap.cell_id}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-2xs text-dim">
                        {gap.nearest_locality ?? 'unnamed'}
                      </span>
                      <span
                        className={cn(
                          'num shrink-0 text-2xs font-semibold',
                          gap.low_resistance ? 'text-forest' : 'text-amber',
                        )}
                      >
                        {dec(gap.resistance, 1)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex w-full min-w-0 items-baseline gap-2 text-2xs text-dim">
                      <span>forest {pct(gap.forest, 0)}</span>
                      <span>built {pct(gap.builtup, 0)}</span>
                      <span>slope {dec(gap.slope, 1)}°</span>
                      {gap.low_resistance ? (
                        <span className="ml-auto text-forest">
                          low-resistance
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>

              <p className="shrink-0 border-t border-line pt-1 text-2xs leading-snug text-dim">
                &ldquo;Low-resistance&rdquo; means at or below the{' '}
                {int(model.low_resistance_pct)}th percentile of the surface (
                {dec(model.low_resistance_cutoff, 1)}). It is a statement about
                this model, not about any animal.
              </p>
            </div>
          </ErrorBoundary>
        </Panel>

        {/* column 3: method and what is missing */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="What is missing from this surface"
            bodyClassName="p-2.5"
            className="shrink-0"
            aside={<StatusChip status="pending" />}
          >
            <ErrorBoundary label="Missing barriers" compact>
              <div className="flex w-full min-w-0 items-start gap-2 border border-tier-red/40 bg-tier-red/5 px-2 py-1.5">
                <AlertTriangle
                  size={12}
                  className="mt-px shrink-0 text-tier-red"
                  aria-hidden
                />
                <p className="min-w-0 flex-1 text-2xs leading-snug text-text">
                  {model.barrier_caveat}
                </p>
              </div>
              <ul className="mt-1.5 space-y-1.5">
                {model.missing_barriers.map((barrier) => (
                  <li key={barrier.name} className="min-w-0">
                    <div className="text-xs text-text">{barrier.name}</div>
                    <p className="text-2xs leading-snug text-muted">
                      {barrier.effect}
                    </p>
                    <div className="text-2xs italic leading-snug text-dim">
                      {barrier.source}
                    </div>
                  </li>
                ))}
              </ul>
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Method & verification"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
          >
            <ErrorBoundary label="Method" compact>
              <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-0.5">
                <Block title="How the endpoints were chosen">
                  {model.block_rule}
                </Block>

                {/* The sensitivity sweep: a finding, not a footnote. */}
                <div className="shrink-0">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
                    The forests are not cleanly severed
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {model.separation_sensitivity.map((row) => (
                      <div
                        key={row.threshold}
                        className="flex w-full min-w-0 items-baseline gap-2 text-2xs"
                      >
                        <span className="num shrink-0 text-dim">
                          ≥{Math.round(row.threshold * 100)}% canopy
                        </span>
                        <span
                          className={cn(
                            'min-w-0 flex-1 truncate',
                            row.separated ? 'text-amber' : 'text-forest',
                          )}
                        >
                          {row.separated
                            ? `${row.blocks} separate blocks (${row.sizes.join(', ')} cells)`
                            : `one connected block (${row.sizes[0]} cells)`}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-1 text-2xs leading-relaxed text-muted">
                    {model.separation_note}
                  </p>
                </div>

                <Block title="How the route was computed">
                  {model.method}
                </Block>

                <div className="shrink-0">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
                    What would make it field-verified
                  </div>
                  <ul className="mt-1 space-y-1">
                    {model.what_would_verify_it.map((item) => (
                      <li key={item} className="flex w-full min-w-0 gap-1.5">
                        <ArrowRight
                          size={11}
                          className="mt-0.5 shrink-0 text-forest"
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 text-2xs leading-snug text-muted">
                          {item}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <p className="shrink-0 border-t border-line pt-1.5 text-2xs leading-snug text-dim">
                  Until then every cell on this screen carries one label and
                  one only:{' '}
                  <span className="text-amber">{model.status_label}</span>.{' '}
                  {int(onRoute.size)} cells are on the modelled route.
                </p>
              </div>
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="shrink-0 border-l-2 border-line-2 pl-2">
      <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
        {title}
      </div>
      <p className="mt-0.5 text-2xs leading-relaxed text-muted">{children}</p>
    </div>
  );
}

function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone?: 'forest' | 'amber' | 'red';
}) {
  return (
    <div className="panel min-w-0 overflow-hidden px-3 py-2">
      <Stat label={label} value={value} note={note} tone={tone ?? 'default'} />
    </div>
  );
}
