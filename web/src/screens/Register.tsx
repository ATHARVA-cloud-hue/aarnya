import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { SortingState, VisibilityState } from '@tanstack/react-table';
import { Columns3, Download, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, StatusChip } from '@/components/ui';
import { csvUrl } from '@/lib/api';
import { int } from '@/lib/format';
import { useGrid } from '@/lib/queries';
import type { CellProps, Tier } from '@/lib/schema';
import { useUi } from '@/lib/store';
import { TIER_CHIP, TIER_LABEL, TIER_ORDER_DESC } from '@/lib/tiers';
import { CellDrawer } from '@/panels/CellDrawer';
import { RegisterTable } from '@/panels/RegisterTable';

/**
 * /register -- the risk register.
 *
 * All 685 cells in a virtualised table, filterable by tier, searchable, with
 * a detail drawer. The layout is a single full-height table with the drawer
 * docked to the right, so the table keeps the maximum possible row count on
 * screen -- this is the screen an officer scans, and rows visible at a glance
 * is the metric that matters.
 */

const COLUMN_LABELS: Record<string, string> = {
  cell_id: 'Cell',
  tier: 'Tier',
  exposure: 'Exposure',
  ndvi_loss: 'NDVI change',
  interface: 'Interface',
  people: 'People/km²',
  forest: 'Forest',
  builtup: 'Built-up',
  slope: 'Slope',
  triggers: 'H/P/R',
  nearest_locality: 'Nearest locality',
};

export function Register() {
  const { data, isLoading, error, refetch } = useGrid();
  const selectedCell = useUi((s) => s.selectedCell);
  const selectCell = useUi((s) => s.selectCell);
  const tierFilter = useUi((s) => s.tierFilter);
  const toggleTier = useUi((s) => s.toggleTier);
  const clearTierFilter = useUi((s) => s.clearTierFilter);

  const [search, setSearch] = useState('');
  // Keeps typing responsive while 685 rows re-filter and re-sort.
  const deferredSearch = useDeferredValue(search);
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'exposure', desc: true },
  ]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [showColumns, setShowColumns] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const cells = data?.cells ?? [];

  const filtered = useMemo(() => {
    const token = deferredSearch.trim().toLowerCase();
    return cells.filter((cell) => {
      if (tierFilter.length > 0 && !tierFilter.includes(cell.tier)) {
        return false;
      }
      if (!token) return true;
      return (
        cell.cell_id.toLowerCase().includes(token) ||
        cell.grid_ref.toLowerCase().includes(token) ||
        (cell.nearest_locality ?? '').toLowerCase().includes(token)
      );
    });
  }, [cells, tierFilter, deferredSearch]);

  const maxExposure = useMemo(
    () =>
      cells.reduce((max, c) => Math.max(max, c.exposure ?? 0), 0) || 100,
    [cells],
  );

  const selected: CellProps | null = useMemo(
    () => cells.find((c) => c.cell_id === selectedCell) ?? null,
    [cells, selectedCell],
  );

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (isLoading) return <Loading label="Loading the register" />;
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

  const exportParams = {
    ...(tierFilter.length > 0 ? { tier: tierFilter.join(',') } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  };

  /**
   * CSV export. The server generates the file; the clipboard is the fallback
   * for the case where the API is not running, so an operator is never stuck
   * without a way to get the data out.
   */
  const copyAsCsv = async () => {
    const columns = [
      'cell_id', 'grid_ref', 'lat', 'lon', 'tier', 'exposure',
      'ndvi_loss', 'interface', 'people', 'forest', 'builtup', 'slope',
      'trigger_habitat', 'nearest_locality',
    ] as const;
    const lines = [columns.join(',')];
    for (const cell of filtered) {
      lines.push(
        columns
          .map((c) => {
            const value = cell[c];
            if (value === null || value === undefined) return '';
            const text = String(value);
            return text.includes(',') ? `"${text}"` : text;
          })
          .join(','),
      );
    }
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${filtered.length} rows copied to the clipboard`);
    } catch {
      setCopied('Clipboard unavailable. Use the server download instead.');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- controls ---- */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border border-line bg-panel px-2.5 py-1.5">
        <div className="flex items-baseline gap-2">
          <h1 className="text-2xs font-semibold uppercase tracking-[0.11em] text-muted">
            Risk register
          </h1>
          <span className="num text-xs text-text">
            {int(filtered.length)}
            {filtered.length !== cells.length ? (
              <span className="text-dim"> / {int(cells.length)}</span>
            ) : null}
          </span>
          <span className="text-2xs text-dim">cells</span>
          <StatusChip status="live" />
        </div>

        <div className="h-4 w-px bg-line" aria-hidden />

        <div className="flex items-center gap-1">
          {TIER_ORDER_DESC.map((tier) => {
            const active = tierFilter.includes(tier);
            const count = cells.filter((c) => c.tier === tier).length;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => toggleTier(tier as Tier)}
                aria-pressed={active}
                className={cn(
                  'chip transition-colors',
                  active
                    ? TIER_CHIP[tier]
                    : 'border-line text-dim hover:border-line-2 hover:text-muted',
                )}
              >
                {TIER_LABEL[tier]}
                <span className="num ml-1 opacity-70">{count}</span>
              </button>
            );
          })}
          {tierFilter.length > 0 ? (
            <button
              type="button"
              onClick={clearTierFilter}
              className="ml-0.5 text-2xs uppercase tracking-wider text-dim hover:text-text"
            >
              clear
            </button>
          ) : null}
        </div>

        <div className="h-4 w-px bg-line" aria-hidden />

        <label className="flex min-w-[170px] flex-1 items-center gap-1.5 border border-line bg-bg px-1.5 py-0.5">
          <Search size={11} className="shrink-0 text-dim" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cell id, grid ref or locality"
            aria-label="Search the register"
            className="min-w-0 flex-1 bg-transparent text-xs text-text outline-none placeholder:text-dim/70"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="shrink-0 text-dim hover:text-text"
            >
              <X size={11} aria-hidden />
            </button>
          ) : null}
        </label>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowColumns((v) => !v)}
            aria-expanded={showColumns}
            className="flex items-center gap-1.5 border border-line px-2 py-1 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text"
          >
            <Columns3 size={11} aria-hidden />
            Columns
          </button>
          {showColumns ? (
            <div className="absolute right-0 top-full z-20 mt-1 w-48 border border-line-2 bg-panel-2 p-1.5">
              {Object.entries(COLUMN_LABELS).map(([id, label]) => {
                const visible = columnVisibility[id] !== false;
                return (
                  <label
                    key={id}
                    className="flex cursor-pointer items-center gap-2 px-1 py-0.5 text-2xs text-muted hover:text-text"
                  >
                    <input
                      type="checkbox"
                      checked={visible}
                      onChange={() =>
                        setColumnVisibility({
                          ...columnVisibility,
                          [id]: !visible,
                        })
                      }
                      className="h-2.5 w-2.5 accent-forest"
                    />
                    {label}
                  </label>
                );
              })}
            </div>
          ) : null}
        </div>

        <a
          href={csvUrl(exportParams)}
          download
          className="flex items-center gap-1.5 border border-line px-2 py-1 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text"
          title="Server-generated CSV of the current filter"
        >
          <Download size={11} aria-hidden />
          CSV
        </a>
        <button
          type="button"
          onClick={copyAsCsv}
          className="border border-line px-2 py-1 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text"
          title="Copy the current filter to the clipboard, if the API is unavailable"
        >
          Copy
        </button>
        {copied ? (
          <span className="text-2xs text-forest" role="status">
            {copied}
          </span>
        ) : null}
      </div>

      {/* ---- table + drawer ---- */}
      <div
        className={cn(
          'grid min-h-0 flex-1 gap-gap',
          selected
            ? 'grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_368px]'
            : 'grid-cols-1',
        )}
      >
        <section className="panel flex min-h-0 min-w-0 flex-col overflow-hidden">
          <ErrorBoundary label="Register table" compact>
            <RegisterTable
              cells={filtered}
              maxExposure={maxExposure}
              sorting={sorting}
              onSortingChange={setSorting}
              columnVisibility={columnVisibility}
              onColumnVisibilityChange={setColumnVisibility}
              selected={selectedCell}
              onSelect={selectCell}
            />
          </ErrorBoundary>
        </section>

        {selected ? (
          <ErrorBoundary label="Cell detail" compact>
            <CellDrawer
              cell={selected}
              collection={data.collection}
              incidents={data.reference.incidents}
              triggers={data.reference.triggers}
              onClose={() => selectCell(null)}
            />
          </ErrorBoundary>
        ) : null}
      </div>
    </div>
  );
}
