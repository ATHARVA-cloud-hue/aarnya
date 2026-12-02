import { ArrowDown, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, StatusChip } from '@/components/ui';
import { dec, int, ordinal } from '@/lib/format';
import { describeDataError, useForecast, useGrid } from '@/lib/queries';
import type { Layer, Meta } from '@/lib/schema';
import type { Reference } from '@/lib/reference';

/**
 * /method -- how Aarnya works, where every number came from, and what it cost.
 *
 * This is the screen a sceptical officer reads before trusting any of the
 * others. It therefore states the uncomfortable things in the same type size
 * as the attractive ones: two of three triggers have no data, the driver
 * model is explanatory rather than predictive, and the pilot cost is an
 * estimate rather than a quotation.
 *
 * Every figure is read from the pipeline's own output, not retyped here, so
 * the provenance table cannot drift away from the data it describes.
 */

export function Method() {
  const grid = useGrid();
  const forecast = useForecast();

  if (grid.isLoading) {
    return (
      <div className="p-gap">
        <Loading label="Loading provenance" />
      </div>
    );
  }
  if (grid.error || !grid.data) {
    return (
      <div className="p-gap">
        <Failed
          label="The reference data could not be loaded."
          detail={describeDataError(grid.error)}
          onRetry={grid.refetch}
        />
      </div>
    );
  }

  const { meta, reference } = grid.data;
  const live = reference.layers.filter((l) => l.status === 'live');
  const pending = reference.layers.filter((l) => l.status !== 'live');

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- the problem, verbatim ---- */}
      <div
        className="flex shrink-0 items-start gap-3 border border-line bg-panel px-3 py-2"
        data-testid="problem-statement"
      >
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-muted">
          Problem statement 5
        </h1>
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          {reference.problem_statement}
        </p>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1.15fr)_minmax(0,1fr)] gap-gap xl:grid-cols-[340px_minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* column 1: the loop */}
        <Panel
          title="The loop"
          bodyClassName="min-h-0 p-2.5"
          aside={<span className="num">{reference.loop_stages.length} stages</span>}
        >
          <ErrorBoundary label="Loop" compact>
            <LoopDiagram stages={reference.loop_stages} />
          </ErrorBoundary>
        </Panel>

        {/* column 2: provenance */}
        <Panel
          title="Provenance · every layer, live or pending"
          bodyClassName="min-h-0 p-2.5"
          aside={
            <span className="num">
              {live.length} live · {pending.length} pending
            </span>
          }
        >
          <ErrorBoundary label="Provenance" compact>
            <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-y-auto pr-0.5">
              {[...live, ...pending].map((layer) => (
                <LayerRow key={layer.key} layer={layer} />
              ))}

              {/* The model is a layer too, and it carries its own status. */}
              {forecast.data ? (
                <div className="shrink-0 border border-amber/35 bg-amber/5 px-2 py-1.5">
                  <div className="flex w-full min-w-0 items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs text-text">
                      Habitat-loss driver model
                    </span>
                    <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
                      explanatory
                    </span>
                  </div>
                  <p className="mt-0.5 text-2xs leading-snug text-muted">
                    {forecast.data.status_label}. Explains{' '}
                    {dec(
                      (forecast.data.variance_explained.find(
                        (v) => v.spec === 'exogenous',
                      )?.r2 ?? 0) * 100,
                      1,
                    )}
                    % of the variance in measured loss, and fails
                    spatial-block cross-validation at R²{' '}
                    {dec(forecast.data.cross_validation.spatial.r2, 2)}. It is
                    a driver diagnostic, not a forecaster.
                  </p>
                </div>
              ) : null}

              <div className="shrink-0 border-t border-line pt-1.5 text-2xs leading-snug text-dim">
                {reference.grid_extent.limitation}
              </div>
            </div>
          </ErrorBoundary>
        </Panel>

        {/* column 3: thresholds, cost, sources */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="Thresholds in use"
            bodyClassName="p-2.5"
            className="shrink-0"
            aside={<StatusChip status="live" />}
          >
            <ErrorBoundary label="Thresholds" compact>
              <Thresholds meta={meta} reference={reference} />
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Cost position"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
          >
            <ErrorBoundary label="Cost" compact>
              <Costs reference={reference} />
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Sources"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
          >
            <ErrorBoundary label="Sources" compact>
              <Sources reference={reference} />
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/**
 * The five operating stages plus the feedback arrow.
 *
 * Stage 3 is drawn differently on purpose. "Confirm" is the gate that makes
 * the rest defensible: without it the system is a satellite heat map that
 * sends alerts, which is the failure mode that trains people to ignore it.
 */
function LoopDiagram({ stages }: { stages: Reference['loop_stages'] }) {
  const main = stages.filter((s) => s.key !== 'learn');
  const learn = stages.find((s) => s.key === 'learn');

  return (
    <div className="flex h-full min-h-0 flex-col gap-0.5">
      {main.map((stage, index) => (
        <div key={stage.key} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            className={cn(
              'flex min-h-0 min-w-0 flex-col justify-center border px-2 py-1.5',
              stage.emphasis
                ? 'border-forest/50 bg-forest/5'
                : 'border-line bg-panel-2/40',
            )}
          >
            <div className="flex w-full min-w-0 items-baseline gap-2">
              <span className="num shrink-0 text-2xs text-dim">
                {String(stage.stage).padStart(2, '0')}
              </span>
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-xs font-semibold',
                  stage.emphasis ? 'text-forest' : 'text-text',
                )}
              >
                {stage.label}
              </span>
              {stage.emphasis ? (
                <span className="shrink-0 text-2xs uppercase tracking-wider text-forest">
                  the gate
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-2xs leading-snug text-muted">
              {stage.detail}
            </p>
          </div>
          {index < main.length - 1 ? (
            <div className="flex shrink-0 justify-center py-px" aria-hidden>
              <ArrowDown size={9} className="text-line-2" />
            </div>
          ) : null}
        </div>
      ))}

      {/* The feedback arrow closes the loop. */}
      {learn ? (
        <div className="mt-1 shrink-0 border border-line-2 border-dashed bg-panel-2/30 px-2 py-1.5">
          <div className="flex w-full min-w-0 items-baseline gap-2">
            <RotateCcw
              size={11}
              className="shrink-0 text-forest"
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-text">
              {learn.label}
            </span>
            <span className="shrink-0 text-2xs uppercase tracking-wider text-dim">
              back to 02
            </span>
          </div>
          <p className="mt-0.5 text-2xs leading-snug text-muted">
            {learn.detail}
          </p>
          <p className="mt-1 border-t border-line pt-1 text-2xs leading-snug text-forest">
            Every confirmed event and every false alarm retrains the
            prediction.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function LayerRow({ layer }: { layer: Layer }) {
  const live = layer.status === 'live';
  return (
    <div
      className={cn(
        'min-w-0 shrink-0 border px-2 py-1.5',
        live ? 'border-line bg-panel-2/40' : 'border-amber/35 bg-amber/5',
      )}
    >
      <div className="flex w-full min-w-0 items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-xs text-text">
          {layer.label}
        </span>
        <StatusChip status={live ? 'live' : 'pending'} />
      </div>
      <div className="truncate text-2xs text-muted" title={layer.source}>
        {layer.source}
      </div>
      {layer.blocker ? (
        <p className="mt-0.5 text-2xs leading-snug text-amber/90">
          {layer.blocker}
        </p>
      ) : layer.detail ? (
        <p className="mt-0.5 text-2xs leading-snug text-dim">{layer.detail}</p>
      ) : null}
      {layer.limitation ? (
        <p className="mt-0.5 text-2xs leading-snug text-dim">
          {layer.limitation}
        </p>
      ) : null}
    </div>
  );
}

function Thresholds({
  meta,
  reference,
}: {
  meta: Meta;
  reference: Reference;
}) {
  const cut = meta.tier_cutoffs;
  const counts = meta.tier_counts;
  const rows = [
    {
      label: 'Priority',
      value: cut.red,
      pct: cut.percentiles.red,
      count: counts.red,
      tone: 'text-tier-red',
    },
    {
      label: 'Elevated',
      value: cut.orange,
      pct: cut.percentiles.orange,
      count: counts.orange,
      tone: 'text-tier-orange',
    },
    {
      label: 'Watch',
      value: cut.yellow,
      pct: cut.percentiles.yellow,
      count: counts.yellow,
      tone: 'text-tier-yellow',
    },
  ];

  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_66px_60px_42px] gap-2 border-b border-line pb-1 text-2xs uppercase tracking-wider text-dim">
        <span>Tier</span>
        <span className="text-right">Exposure</span>
        <span className="text-right">Percentile</span>
        <span className="text-right">Cells</span>
      </div>
      {rows.map((row) => (
        <div
          key={row.label}
          className="grid grid-cols-[minmax(0,1fr)_66px_60px_42px] items-baseline gap-2 border-b border-line/60 py-1 text-2xs"
        >
          <span className={cn('truncate font-semibold', row.tone)}>
            {row.label}
          </span>
          <span className="num text-right text-text">
            ≥ {dec(row.value, 2)}
          </span>
          <span className="num text-right text-dim">{ordinal(row.pct)}</span>
          <span className="num text-right text-muted">{int(row.count)}</span>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,1fr)_66px_60px_42px] items-baseline gap-2 py-1 text-2xs">
        <span className="truncate text-muted">Normal</span>
        <span className="num text-right text-dim">below</span>
        <span className="num text-right text-dim">—</span>
        <span className="num text-right text-muted">{int(counts.green)}</span>
      </div>

      <div className="mt-1.5 border-t border-line pt-1.5">
        <div className="flex w-full min-w-0 items-baseline gap-2 text-2xs">
          <span className="min-w-0 flex-1 truncate text-text">
            Habitat trigger
          </span>
          <span className="num shrink-0 text-text">
            NDVI ≥ {dec(meta.thresholds.habitat_ndvi_loss ?? 0.05, 2)}
          </span>
          <span className="num shrink-0 text-tier-red">
            {int(meta.triggers.habitat.fired)} fire
          </span>
        </div>
        <p className="mt-1 text-2xs leading-snug text-dim">
          Cut-offs are percentiles of the real exposure distribution, not round
          numbers chosen to look decisive. {reference.escalation_rule}
        </p>
      </div>
    </div>
  );
}

function Costs({ reference }: { reference: Reference }) {
  const comparison = reference.costs.find((c) => c.kind === 'comparison');
  const netra = reference.costs.filter((c) => c.kind === 'netra');
  const low = netra[0];
  const high = netra[netra.length - 1];

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="min-w-0 border border-line px-2 py-1.5">
          <div className="truncate text-2xs uppercase tracking-wider text-dim">
            Comparable system
          </div>
          <div className="num mt-0.5 text-lg font-semibold leading-none text-muted">
            {comparison?.label}
          </div>
          <div className="mt-1 text-2xs leading-snug text-dim">
            {comparison?.item}
          </div>
        </div>
        <div className="min-w-0 border border-forest/40 bg-forest/5 px-2 py-1.5">
          <div className="truncate text-2xs uppercase tracking-wider text-forest">
            Aarnya pilot
          </div>
          <div className="num mt-0.5 text-lg font-semibold leading-none text-forest">
            {low?.label}–{high?.label.replace(/^\D+/, '')}
          </div>
          <div className="mt-1 text-2xs leading-snug text-dim">
            Estimate, not a quotation. Hardware, installation and one season.
          </div>
        </div>
      </div>

      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5">
        {reference.cost_lines.map((line) => (
          <li
            key={line.item}
            className="flex w-full min-w-0 items-baseline gap-2 border-b border-line/50 py-0.5 text-2xs"
          >
            <span className="min-w-0 flex-1 truncate text-text">
              {line.item}
            </span>
            <span className="num shrink-0 text-forest">{line.cost}</span>
            <span className="w-[108px] shrink-0 truncate text-right text-dim">
              {line.note}
            </span>
          </li>
        ))}
      </ul>

      <p className="shrink-0 text-2xs leading-snug text-dim">
        The software layer is free because every component is open. The money
        goes into poles, panels, batteries and the people who install and
        answer them — and LoRaWAN means no SIM and no monthly bill per camera.
      </p>
    </div>
  );
}

function Sources({ reference }: { reference: Reference }) {
  const datasets = [
    ['Copernicus Sentinel-2 L2A', 'NDVI change, both dry seasons'],
    ['ESA WorldCover 10 m v200', 'Tree cover and built-up share'],
    ['WorldPop 2020, 100 m', 'Population per cell'],
    ['SRTM 30 m', 'Mean slope'],
    ['WDPA / protected-area boundaries', 'SGNP and Tungareshwar extents'],
    ['MegaDetector v5', 'Camera-trap classification (not run here)'],
    ['EarthRanger', 'Open operations platform, referenced not deployed'],
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        <div>
        <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
          Reports and literature
        </div>
        <ul className="mt-1 space-y-1">
          {Object.values(reference.sources).map((source) => (
            <li
              key={source}
              className="text-2xs leading-snug text-muted"
            >
              {source}
            </li>
          ))}
          <li className="text-2xs leading-snug text-muted">
            Maharashtra Forest Department and WCS-India (2024), leopard
            population census, Sanjay Gandhi National Park.
          </li>
        </ul>
      </div>

      <div>
        <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
          Datasets and tools
        </div>
        <ul className="mt-1 space-y-0.5">
          {datasets.map(([name, use]) => (
            <li
              key={name}
              className="flex w-full min-w-0 items-baseline gap-2 text-2xs"
            >
              <span className="min-w-0 flex-1 truncate text-text">{name}</span>
              <span className="w-[136px] shrink-0 truncate text-right text-dim">
                {use}
              </span>
            </li>
          ))}
        </ul>
      </div>
      </div>

      <p className="shrink-0 border-t border-line pt-1.5 text-2xs leading-snug text-dim">
        Full licences and citations are in SOURCES.md. Every dataset above is
        open; none required a purchase.
      </p>
    </div>
  );
}
