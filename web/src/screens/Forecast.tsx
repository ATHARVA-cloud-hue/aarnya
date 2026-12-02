import { useMemo, useState } from 'react';
import { FlaskConical, Mountain } from 'lucide-react';
import { cn } from '@/lib/cn';
import { CellMap, THEMES } from '@/components/CellMap';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, Stat, StatusChip } from '@/components/ui';
import { dec, int } from '@/lib/format';
import { describeDataError, useForecast, useGrid } from '@/lib/queries';
import type { CellProps } from '@/lib/schema';
import { DriverRanking } from '@/panels/DriverRanking';
import { ModelLimits } from '@/panels/ModelLimits';
import { ValidationCheck } from '@/panels/ValidationCheck';

/**
 * /forecast -- the habitat-loss driver model.
 *
 * The central design decision on this screen is that it must NOT read as a
 * forecast. It is a single-period, explanatory model that fails spatial
 * cross-validation, and the page says so above the fold, next to every
 * number, and on the map layer.
 *
 * Nothing is computed here. `pipeline/model.py` fits the model, writes
 * forecast.json and the per-cell fitted values, and the figures are pinned by
 * `ingest.FORECAST_BASELINE` so they cannot drift without a test going red.
 */

type Tab = 'validation' | 'map';

export function Forecast() {
  const grid = useGrid();
  const forecast = useForecast();
  const [tab, setTab] = useState<Tab>('validation');
  const [selected, setSelected] = useState<CellProps | null>(null);

  const isLoading = grid.isLoading || forecast.isLoading;
  const error = grid.error ?? (forecast.error as Error | null);

  const fitTheme = useMemo(
    () => THEMES.find((t) => t.key === 'fitted_loss')!,
    [],
  );

  if (isLoading) {
    return (
      <div className="p-gap">
        <Loading label="Loading the driver model" />
      </div>
    );
  }
  if (error || !grid.data || !forecast.data) {
    return (
      <div className="p-gap">
        <Failed
          label="The driver model output could not be loaded."
          detail={
            error
              ? describeDataError(error)
              : 'Run the driver model: python -m pipeline.model'
          }
          onRetry={() => {
            grid.refetch();
            void forecast.refetch();
          }}
        />
      </div>
    );
  }

  const model = forecast.data;
  const { collection, reference } = grid.data;
  const slope = model.occurrence_model.odds.find((o) => o.name === 'slope');
  const nbrBuiltup = model.drivers.find((d) => d.name === 'nbr_builtup');
  const exogenous = model.variance_explained.find(
    (v) => v.spec === 'exogenous',
  );
  const spatial = model.variance_explained.find((v) => v.spec === 'spatial');

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- the status banner. First thing read, deliberately. ---- */}
      <div
        className="flex shrink-0 items-center gap-3 border border-amber/45 bg-amber/5 px-3 py-2"
        data-testid="forecast-status"
      >
        <FlaskConical size={14} className="shrink-0 text-amber" aria-hidden />
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-amber">
          Driver diagnostic
        </h1>
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          {model.headline}. It explains where habitat loss has already been
          measured; it does not predict where loss happens next, and it fails
          when asked to generalise to a region it has not seen.
        </p>
        <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
          {model.status_label}
        </span>
      </div>

      {/* ---- what the model does and does not explain ---- */}
      <div className="grid shrink-0 grid-cols-5 gap-gap">
        <Figure
          label="Variance explained"
          value={`${dec((exogenous?.r2 ?? 0) * 100, 1)}%`}
          note="Exogenous spec · R² on the NDVI change"
          tone="default"
        />
        <Figure
          label="With spatial terms"
          value={`${dec((spatial?.r2 ?? 0) * 100, 1)}%`}
          note="Lag-X. Best fit, still one period."
          tone="default"
        />
        <Figure
          label="Occurrence AUC"
          value={dec(model.occurrence_model.auc, 3)}
          note={`Did loss happen? ${model.occurrence_model.events} of ${model.occurrence_model.n} cells`}
          tone="forest"
        />
        <Figure
          label="Held-out region"
          value={`${model.cross_validation.spatial.r2! >= 0 ? '+' : '−'}${dec(Math.abs(model.cross_validation.spatial.r2!), 2)}`}
          note="Spatial-block R². Below zero: it fails."
          tone="red"
        />
        <Figure
          label="Cells fitted"
          value={int(model.n_cells_scored)}
          note={`${model.n_cells_dropped} dropped — no NDVI outcome`}
          tone="default"
        />
      </div>

      {/* ---- three columns ---- */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)_360px] gap-gap xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_400px]">
        {/* column 1: the drivers */}
        <Panel
          title="Driver ranking"
          bodyClassName="min-h-0 p-2.5"
          aside={
            <>
              <span className="num">{model.importance.length} drivers</span>
              <StatusChip status="live" />
            </>
          }
        >
          <ErrorBoundary label="Driver ranking" compact>
            <DriverRanking
              drivers={model.drivers}
              importance={model.importance}
            >
              {nbrBuiltup ? (
                <div className="shrink-0 border border-line-2 bg-panel-2/60 px-2.5 py-2">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-amber">
                    Why surrounding built-up has a negative sign
                  </div>
                  <p className="mt-1 text-2xs leading-relaxed text-muted">
                    Built-up surroundings are the strongest coefficient in the
                    model (β {dec(nbrBuiltup.beta, 2)}) and it points the
                    &ldquo;wrong&rdquo; way: more concrete nearby, less recent
                    NDVI loss. That is not a bug. Already-urban areas lost their
                    forest years before this measurement window opened, so there
                    is little left to lose. Recent loss is happening at the{' '}
                    <span className="text-text">frontier</span>, not in the
                    built-up core.
                  </p>
                  <p className="mt-1 text-2xs leading-relaxed text-dim">
                    This is precisely why predictors must be lagged in a
                    multi-year panel: the model needs the state of a cell{' '}
                    <span className="text-muted">before</span> the loss, not
                    after it.
                  </p>
                </div>
              ) : null}
            </DriverRanking>
          </ErrorBoundary>
        </Panel>

        {/* column 2: the honesty check, with the map behind a tab */}
        <Panel
          title={
            tab === 'validation'
              ? 'Validation · random folds vs spatial blocks'
              : 'In-sample fit, per cell'
          }
          bodyClassName="min-h-0 p-2.5"
          flush={tab === 'map'}
          aside={
            <div className="flex gap-px">
              <TabButton
                active={tab === 'validation'}
                onClick={() => setTab('validation')}
              >
                Validation
              </TabButton>
              <TabButton active={tab === 'map'} onClick={() => setTab('map')}>
                Model fit
              </TabButton>
            </div>
          }
        >
          <ErrorBoundary label="Validation" compact>
            {tab === 'validation' ? (
              <ValidationCheck forecast={model} />
            ) : (
              <div className="flex h-full min-h-0 flex-col">
                <div className="min-h-0 flex-1">
                  <CellMap
                    cells={collection}
                    incidents={reference.incidents}
                    theme="fitted_loss"
                    selected={selected?.cell_id ?? null}
                    onSelect={setSelected}
                    showSites={false}
                  />
                </div>
                <div className="shrink-0 border-t border-line p-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-2xs text-amber">
                      {fitTheme.unit}
                    </span>
                    {selected ? (
                      <span className="num shrink-0 text-2xs text-text">
                        {selected.cell_id} · fit{' '}
                        {selected.fitted_loss == null
                          ? '—'
                          : dec(selected.fitted_loss, 4)}{' '}
                        · measured{' '}
                        {selected.ndvi_loss == null
                          ? '—'
                          : dec(selected.ndvi_loss, 4)}
                      </span>
                    ) : (
                      <span className="shrink-0 text-2xs text-dim">
                        click a cell to compare fit with measurement
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex gap-px">
                    {fitTheme.stops.map((stop) => (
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
                    These are values the model reproduces for loss that was{' '}
                    <span className="text-muted">already measured</span>. A cell
                    shaded dark here is not a cell predicted to lose forest.
                  </p>
                </div>
              </div>
            )}
          </ErrorBoundary>
        </Panel>

        {/* column 3: the one robust result, then every limitation */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="The one robust result"
            bodyClassName="p-2.5"
            className="shrink-0"
          >
            <ErrorBoundary label="Slope finding" compact>
              <div className="flex w-full min-w-0 items-start gap-2.5">
                <Mountain
                  size={18}
                  className="mt-0.5 shrink-0 text-forest"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="flex w-full min-w-0 items-baseline gap-2">
                    <span className="text-sm font-semibold text-text">
                      Slope
                    </span>
                    <span className="num text-xs text-forest">
                      ×{dec(slope?.odds_ratio ?? 0, 3)} odds
                    </span>
                    <span className="num shrink-0 text-2xs text-dim">
                      p {dec(slope?.p ?? 0, 3)}
                    </span>
                  </div>
                  <p className="mt-1 text-2xs leading-relaxed text-muted">
                    Each additional standard deviation of terrain slope
                    multiplies the odds of a loss event by{' '}
                    <span className="num text-text">
                      {dec(slope?.odds_ratio ?? 0, 2)}
                    </span>
                    . Steep ground resists clearing — it is hard to build on and
                    hard to reach. It is also{' '}
                    <span className="text-text">
                      first in permutation importance
                    </span>{' '}
                    ({dec(model.importance[0]!.importance, 2)}), and it is the
                    only driver that holds its rank across every specification
                    on this page.
                  </p>
                </div>
              </div>
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Provenance & limitations"
            bodyClassName="min-h-0 p-2.5"
            aside={<StatusChip status="pending" />}
          >
            <ErrorBoundary label="Limitations" compact>
              <ModelLimits forecast={model} />
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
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
  tone: 'default' | 'forest' | 'red';
}) {
  return (
    <div className="panel min-w-0 overflow-hidden px-3 py-2">
      <Stat label={label} value={value} note={note} tone={tone} />
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'border px-1.5 py-0.5 text-2xs uppercase tracking-wider transition-colors',
        active
          ? 'border-forest/50 bg-forest/10 text-forest'
          : 'border-line text-dim hover:border-line-2 hover:text-muted',
      )}
    >
      {children}
    </button>
  );
}
