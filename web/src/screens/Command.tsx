import { useCallback, useMemo } from 'react';
import { CellMap } from '@/components/CellMap';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, StatusChip } from '@/components/ui';
import { useGrid } from '@/lib/queries';
import { useUi } from '@/lib/store';
import { rankByExposure } from '@/lib/data';
import { dec, int } from '@/lib/format';
import { AlertTiers } from '@/panels/AlertTiers';
import { DocumentedSites } from '@/panels/DocumentedSites';
import { InterfaceScatter } from '@/panels/InterfaceScatter';
import { KpiStrip } from '@/panels/KpiStrip';
import { MapLegend } from '@/panels/MapLegend';
import { SelectedCell } from '@/panels/SelectedCell';
import { SqueezeRanking } from '@/panels/SqueezeRanking';
import { TriggerStatus } from '@/panels/TriggerStatus';

const TOP_N = 7;

/**
 * /command -- the Command Centre.
 *
 * Layout follows the proportion rules in section 7 of the build brief. The
 * study area is tall and narrow (roughly 1:2), so the map gets a column sized
 * to its own aspect -- about 400 px against the available height -- rather
 * than a wide container that would leave dead space beside the grid. The
 * remaining width carries real content in two further columns:
 *
 *     map + legend  |  interface scatter + squeeze ranking  |  status
 *
 * Nothing scrolls horizontally, each column fills its height, and the
 * selected-cell detail is an overlay on the map so selecting a cell never
 * reflows the screen or leaves a panel empty.
 */
export function Command() {
  const { data, isLoading, error, refetch } = useGrid();
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const basemap = useUi((s) => s.basemap);
  const toggleBasemap = useUi((s) => s.toggleBasemap);
  const sites = useUi((s) => s.sites);
  const toggleSites = useUi((s) => s.toggleSites);
  const selectedCell = useUi((s) => s.selectedCell);
  const selectCell = useUi((s) => s.selectCell);
  const tierFilter = useUi((s) => s.tierFilter);
  const toggleTier = useUi((s) => s.toggleTier);

  const cells = data?.cells ?? [];

  const topCells = useMemo(
    () => rankByExposure(cells, TOP_N).map((c) => c.cell_id),
    [cells],
  );

  const selected = useMemo(
    () => cells.find((c) => c.cell_id === selectedCell) ?? null,
    [cells, selectedCell],
  );

  const handleMapSelect = useCallback(
    (props: { cell_id: string } | null) => {
      selectCell(props?.cell_id ?? null);
    },
    [selectCell],
  );

  if (isLoading) {
    return <Loading label="Loading the register" />;
  }

  if (error || !data) {
    return (
      <Failed
        label="The register could not be loaded"
        detail={
          error?.message ??
          'Run the pipeline first: python pipeline/ingest.py --validate'
        }
        onRetry={refetch}
      />
    );
  }

  const { meta, reference, collection } = data;

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      <ErrorBoundary label="KPI strip" compact>
        <KpiStrip cells={cells} meta={meta} reference={reference} />
      </ErrorBoundary>

      <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)_300px] gap-gap xl:grid-cols-[400px_minmax(0,1fr)_340px]">
        {/* ---- column 1: the map, sized to the study area's own aspect ---- */}
        <Panel
          title="Register grid"
          flush
          className="min-h-0"
          bodyClassName="flex flex-col min-h-0"
          aside={
            <>
              <span className="num">{int(meta.cell_count)} cells</span>
              <StatusChip status="live" />
            </>
          }
        >
          <div className="relative min-h-0 flex-1">
            <ErrorBoundary label="Map" compact>
              <CellMap
                cells={collection}
                incidents={reference.incidents}
                theme={theme}
                highlight={topCells}
                selected={selectedCell}
                onSelect={handleMapSelect}
                showSites={sites}
                showBasemap={basemap}
              />
            </ErrorBoundary>
            {selected ? (
              <SelectedCell
                cell={selected}
                onClose={() => selectCell(null)}
              />
            ) : null}
          </div>
          <MapLegend
            theme={theme}
            onThemeChange={setTheme}
            meta={meta}
            basemap={basemap}
            onBasemapToggle={toggleBasemap}
            sites={sites}
            onSitesToggle={toggleSites}
          />
        </Panel>

        {/* ---- column 2: analysis ---- */}
        <div className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_minmax(0,1.08fr)] gap-gap">
          <Panel
            title="The interface, plotted"
            bodyClassName="min-h-0"
            aside={
              <>
                <span className="num">{int(cells.length)} cells</span>
                <StatusChip status="live" />
              </>
            }
          >
            <ErrorBoundary label="Interface scatter" compact>
              <InterfaceScatter cells={cells} />
            </ErrorBoundary>
          </Panel>

          <Panel
            title={`Where the squeeze is · top ${TOP_N} by exposure`}
            bodyClassName="min-h-0 p-2"
            aside={
              <>
                <span className="num">
                  priority ≥ {dec(meta.tier_cutoffs.red, 1)}
                </span>
                <StatusChip status="live" />
              </>
            }
          >
            <ErrorBoundary label="Exposure ranking" compact>
              <SqueezeRanking
                cells={cells}
                limit={TOP_N}
                selected={selectedCell}
                onSelect={selectCell}
              />
            </ErrorBoundary>
          </Panel>
        </div>

        {/* ---- column 3: status ---- */}
        <div className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1.12fr)_minmax(0,1.04fr)_minmax(0,1.16fr)] gap-gap">
          <Panel
            title="Escalation triggers"
            bodyClassName="min-h-0 p-2"
            aside={<span className="num">2 of 3 to escalate</span>}
          >
            <ErrorBoundary label="Trigger status" compact>
              <TriggerStatus
                triggers={reference.triggers}
                meta={meta}
                escalationRule={reference.escalation_rule}
              />
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Alert tiers · cells, not alerts sent"
            bodyClassName="min-h-0 p-2"
            aside={<span className="num">{int(cells.length)} total</span>}
          >
            <ErrorBoundary label="Alert tiers" compact>
              <AlertTiers
                doctrine={reference.tier_doctrine}
                counts={{
                  green: meta.tier_counts.green ?? 0,
                  yellow: meta.tier_counts.yellow ?? 0,
                  orange: meta.tier_counts.orange ?? 0,
                  red: meta.tier_counts.red ?? 0,
                }}
                total={cells.length}
                activeFilter={tierFilter}
                onFilter={toggleTier}
              />
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Documented interaction sites"
            bodyClassName="min-h-0 p-2"
            aside={
              <>
                <span className="num">
                  {reference.incidents.length} events
                </span>
                <StatusChip status="live" />
              </>
            }
          >
            <ErrorBoundary label="Documented sites" compact>
              <DocumentedSites
                incidents={reference.incidents}
                gridLimitation={reference.grid_extent.limitation}
                onSelect={selectCell}
              />
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}
