import { useMemo, useState } from 'react';
import { Droplets, Building2, HelpCircle } from 'lucide-react';
import { CellMap, THEMES } from '@/components/CellMap';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, Stat, StatusChip } from '@/components/ui';
import { rankByNdviLoss } from '@/lib/data';
import { dec, int, pct } from '@/lib/format';
import { describeDataError, useGrid } from '@/lib/queries';
import type { CellProps } from '@/lib/schema';
import { LossHistogram } from '@/panels/LossHistogram';
import { LossRanking } from '@/panels/LossRanking';
import { NdviMethod } from '@/panels/NdviMethod';

/**
 * /habitat -- feed 1, the NDVI habitat-change surface.
 *
 * This is the only one of the three feeds that is live, and the screen's job
 * is to show exactly how the number was made, so a forest officer can decide
 * whether to believe it. Method on the left, the measured distribution and
 * ranked cells in the middle, the loss-only map on the right.
 *
 * The four unmeasured cells are given their own panel rather than a footnote.
 * They are null in the data and null on the map, and the reason for each is
 * read off its own attributes by the pipeline.
 */

const RANK_LIMIT = 40;

export function Habitat() {
  const { data, isLoading, error, refetch } = useGrid();
  const [selected, setSelected] = useState<CellProps | null>(null);

  const theme = useMemo(() => THEMES.find((t) => t.key === 'loss_only')!, []);

  const ranked = useMemo(
    () => (data ? rankByNdviLoss(data.cells, RANK_LIMIT) : []),
    [data],
  );

  if (isLoading) {
    return (
      <div className="p-gap">
        <Loading label="Loading the habitat surface" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="p-gap">
        <Failed
          label="The habitat surface could not be loaded."
          detail={describeDataError(error)}
          onRetry={refetch}
        />
      </div>
    );
  }

  const { cells, collection, meta, reference } = data;
  // `stats` is a Record lookup, so it is optional at the type level
  // even though the pipeline always writes it.
  const stats = meta.stats.ndvi_loss;
  if (!stats) return null;
  const threshold = meta.thresholds.habitat_ndvi_loss ?? 0.05;
  const firing = cells.filter((c) => c.trigger_habitat === true).length;
  const gained = cells.filter(
    (c) => c.ndvi_loss != null && c.ndvi_loss < 0,
  ).length;
  const nulls = meta.null_ndvi_detail ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- what this feed is ---- */}
      <div className="flex shrink-0 items-center gap-3 border border-line bg-panel px-3 py-2">
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-muted">
          Habitat change
        </h1>
        <StatusChip status="live" />
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          Sentinel-2 NDVI differenced between two dry seasons, averaged into
          the 1 km grid. This is the one escalation trigger that is live, and
          it is measured from open satellite data that anyone can reproduce.
        </p>
        <span className="num shrink-0 text-2xs text-dim">
          Sentinel-2 L2A · 2022/23 → 2025/26
        </span>
      </div>

      {/* ---- the measurement in five numbers ---- */}
      <div className="grid shrink-0 grid-cols-5 gap-gap">
        <Figure
          label="Cells measured"
          value={int(stats.count)}
          note={`of ${int(meta.cell_count)} · ${stats.nulls} have no valid pixel`}
        />
        <Figure
          label="Mean change"
          value={dec(stats.mean, 4)}
          note="across the measured grid — near stable"
        />
        <Figure
          label="Greatest loss"
          value={dec(stats.max, 4)}
          note={`single cell · ${ranked[0]?.cell_id ?? '—'}`}
          tone="red"
        />
        <Figure
          label="Trigger fires"
          value={int(firing)}
          note={`cells at or above ${dec(threshold, 2)} NDVI drop`}
          tone="red"
        />
        <Figure
          label="Gained vegetation"
          value={int(gained)}
          note="cells greener than the baseline season"
          tone="forest"
        />
      </div>

      {/* ---- three columns ---- */}
      <div className="grid min-h-0 flex-1 grid-cols-[320px_minmax(0,1fr)_minmax(0,0.92fr)] gap-gap xl:grid-cols-[370px_minmax(0,1fr)_minmax(0,0.95fr)]">
        {/* column 1: how the number is made */}
        <Panel
          title="Method · scene to cell"
          bodyClassName="min-h-0 p-2"
          aside={<span className="num">6 steps</span>}
        >
          <ErrorBoundary label="NDVI method" compact>
            <NdviMethod steps={reference.ndvi_method_steps} meta={meta} />
          </ErrorBoundary>
        </Panel>

        {/* column 2: the distribution, then the ranked cells */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="Distribution of measured change"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-[1.05]"
            aside={
              <span className="num">
                {int(stats.count)} cells · 24 bins
              </span>
            }
          >
            <ErrorBoundary label="Loss histogram" compact>
              <LossHistogram
                bins={meta.histograms.ndvi_loss ?? []}
                meta={meta}
                firing={firing}
              />
            </ErrorBoundary>
          </Panel>

          <Panel
            title={`Greatest measured loss · top ${RANK_LIMIT}`}
            bodyClassName="min-h-0 p-0 pt-1.5"
            className="min-h-0 flex-1"
            aside={<StatusChip status="live" />}
          >
            <ErrorBoundary label="Loss ranking" compact>
              <LossRanking
                cells={ranked}
                threshold={threshold}
                selected={selected?.cell_id ?? null}
                onSelect={setSelected}
              />
            </ErrorBoundary>
          </Panel>
        </div>

        {/* column 3: the loss-only map, then the unmeasured cells */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="Loss-only layer"
            flush
            className="min-h-0 flex-1"
            aside={
              selected ? (
                <span className="num">
                  {selected.cell_id} · +{dec(selected.ndvi_loss, 4)}
                </span>
              ) : (
                <span>gain and no-change suppressed</span>
              )
            }
          >
            <ErrorBoundary label="Loss map" compact>
              <div className="flex h-full min-h-0 flex-col">
                <div className="min-h-0 flex-1">
                  <CellMap
                    cells={collection}
                    incidents={reference.incidents}
                    theme="loss_only"
                    selected={selected?.cell_id ?? null}
                    onSelect={setSelected}
                    showSites={false}
                  />
                </div>
                <div className="shrink-0 border-t border-line p-2">
                  <div className="flex gap-px">
                    <div className="w-[52px] shrink-0 pr-1.5">
                      <div
                        className="h-2.5 w-full"
                        style={{ backgroundColor: '#DFD8C6' }}
                        aria-hidden
                      />
                      <div className="mt-0.5 whitespace-nowrap text-center text-2xs italic leading-none text-dim/80">
                        no loss
                      </div>
                    </div>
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
                    <div className="w-[42px] shrink-0 pl-1.5">
                      <div
                        className="h-2.5 w-full border border-line-2"
                        style={{ backgroundColor: '#BDB6A8' }}
                        aria-hidden
                      />
                      <div className="mt-0.5 whitespace-nowrap text-center text-2xs italic leading-none text-dim/80">
                        no data
                      </div>
                    </div>
                  </div>
                  <p className="mt-1 text-2xs leading-snug text-dim">
                    {theme.unit}. &ldquo;No loss&rdquo; means measured and
                    stable or greener;{' '}
                    <span className="text-muted">&ldquo;no data&rdquo;</span>{' '}
                    means never measured. They are different states and are
                    coloured differently.
                  </p>
                </div>
              </div>
            </ErrorBoundary>
          </Panel>

          {/* The four unmeasured cells, with the evidence for each. */}
          <Panel
            title={`${nulls.length} cells have no measurement`}
            bodyClassName="p-2"
            className="shrink-0"
            aside={<span className="num">preserved as null</span>}
          >
            <ErrorBoundary label="Unmeasured cells" compact>
              <div className="space-y-1">
                {nulls.map((cell) => (
                  <div
                    key={cell.cell_id}
                    className="flex w-full min-w-0 items-start gap-2 border border-line bg-panel-2/40 px-2 py-1"
                  >
                    <ReasonIcon reason={cell.reason} />
                    <div className="min-w-0 flex-1">
                      <div className="flex w-full min-w-0 items-baseline gap-2">
                        <span className="num shrink-0 text-2xs text-text">
                          {cell.cell_id}
                        </span>
                        <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
                          {cell.reason}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-right text-2xs text-dim">
                          {cell.nearest_locality ?? 'unnamed'} ·{' '}
                          {pct(cell.builtup, 0)} built
                        </span>
                      </div>
                      <p className="text-2xs leading-snug text-muted">
                        {cell.evidence}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-2xs leading-snug text-dim">
                These cells are stored as <span className="text-text">null</span>
                , never as 0. Writing 0 would assert &ldquo;measured, and no
                habitat loss here&rdquo;, which is a different and false claim.
                Their exposure score renormalises the remaining weights and is
                flagged partial, and their habitat trigger stays{' '}
                <span className="text-text">no data</span> rather than{' '}
                <span className="text-text">not fired</span>.
              </p>
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function ReasonIcon({ reason }: { reason: string }) {
  const common = 'mt-0.5 shrink-0 text-dim';
  if (reason === 'open water') {
    return <Droplets size={12} className={common} aria-hidden />;
  }
  if (reason === 'built over') {
    return <Building2 size={12} className={common} aria-hidden />;
  }
  return <HelpCircle size={12} className={common} aria-hidden />;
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
  tone?: 'forest' | 'red';
}) {
  return (
    <div className="panel min-w-0 overflow-hidden px-3 py-2">
      <Stat label={label} value={value} note={note} tone={tone ?? 'default'} />
    </div>
  );
}
