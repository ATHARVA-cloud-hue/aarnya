import { useMemo, useRef } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { dec, int, km, pct, signed } from '@/lib/format';
import type { CellProps } from '@/lib/schema';
import { TIER_BAR, TIER_TEXT } from '@/lib/tiers';
import { TriggerChip } from '@/components/ui';

/**
 * The risk register: all 685 cells, sortable on every column, virtualised.
 *
 * Virtualisation is not decoration at this size -- 685 rows x 11 columns is
 * enough DOM to make sorting visibly janky, and section 11 of the build brief
 * requires the table to be virtualised. Only the visible window is rendered;
 * the scroll container keeps the full height so the scrollbar stays honest.
 */

interface Props {
  cells: CellProps[];
  maxExposure: number;
  sorting: SortingState;
  onSortingChange: (next: SortingState) => void;
  columnVisibility: VisibilityState;
  onColumnVisibilityChange: (next: VisibilityState) => void;
  selected: string | null;
  onSelect: (cellId: string) => void;
}

export function RegisterTable({
  cells,
  maxExposure,
  sorting,
  onSortingChange,
  columnVisibility,
  onColumnVisibilityChange,
  selected,
  onSelect,
}: Props) {
  const columns = useMemo<ColumnDef<CellProps>[]>(
    () => [
      {
        id: 'cell_id',
        accessorKey: 'cell_id',
        header: 'Cell',
        size: 58,
        cell: (ctx) => (
          <span className="num font-medium text-text">
            {ctx.getValue<string>()}
          </span>
        ),
      },
      {
        id: 'tier',
        accessorKey: 'tier',
        header: 'Tier',
        size: 76,
        // Sort by severity, not alphabetically: "green" before "orange" is
        // meaningless to an officer scanning for the worst cells.
        sortingFn: (a, b) => {
          const rank = { green: 0, yellow: 1, orange: 2, red: 3 } as const;
          return rank[a.original.tier] - rank[b.original.tier];
        },
        cell: (ctx) => {
          const cell = ctx.row.original;
          return (
            <span
              className={cn(
                'text-2xs uppercase tracking-wider',
                TIER_TEXT[cell.tier],
              )}
            >
              {cell.tier_label}
            </span>
          );
        },
      },
      {
        id: 'exposure',
        accessorKey: 'exposure',
        header: 'Exposure',
        size: 110,
        sortUndefined: 'last',
        cell: (ctx) => {
          const cell = ctx.row.original;
          return (
            <div className="flex items-center gap-1.5">
              <span className="num w-8 shrink-0 text-right text-text">
                {dec(cell.exposure, 1)}
              </span>
              <span className="h-1.5 min-w-0 flex-1 bg-panel-3">
                <span
                  className={cn('block h-full', TIER_BAR[cell.tier])}
                  style={{
                    width: `${Math.max(
                      1,
                      ((cell.exposure ?? 0) / maxExposure) * 100,
                    )}%`,
                  }}
                />
              </span>
              {cell.exposure_partial ? (
                <span
                  className="shrink-0 text-2xs text-amber"
                  title="Partial score: this cell has no NDVI measurement, so the remaining weights were renormalised."
                >
                  ◐
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'ndvi_loss',
        accessorKey: 'ndvi_loss',
        header: 'NDVI change',
        size: 86,
        sortUndefined: 'last',
        cell: (ctx) => {
          const value = ctx.getValue<number | null>();
          return value == null ? (
            <span className="text-2xs italic text-dim">no data</span>
          ) : (
            <span
              className={cn(
                'num',
                value >= 0.05 ? 'text-tier-red' : 'text-muted',
              )}
            >
              {signed(value, 4)}
            </span>
          );
        },
      },
      {
        id: 'interface',
        accessorKey: 'interface',
        header: 'Interface',
        size: 72,
        sortUndefined: 'last',
        cell: (ctx) => (
          <span className="num text-muted">
            {dec(ctx.getValue<number | null>(), 3)}
          </span>
        ),
      },
      {
        id: 'people',
        accessorKey: 'people',
        header: 'People/km²',
        size: 76,
        sortUndefined: 'last',
        cell: (ctx) => (
          <span className="num text-muted">
            {int(ctx.getValue<number | null>())}
          </span>
        ),
      },
      {
        id: 'forest',
        accessorKey: 'forest',
        header: 'Forest',
        size: 58,
        sortUndefined: 'last',
        cell: (ctx) => (
          <span className="num text-muted">
            {pct(ctx.getValue<number | null>())}
          </span>
        ),
      },
      {
        id: 'builtup',
        accessorKey: 'builtup',
        header: 'Built-up',
        size: 60,
        sortUndefined: 'last',
        cell: (ctx) => (
          <span className="num text-muted">
            {pct(ctx.getValue<number | null>())}
          </span>
        ),
      },
      {
        id: 'slope',
        accessorKey: 'slope',
        header: 'Slope',
        size: 56,
        sortUndefined: 'last',
        cell: (ctx) => (
          <span className="num text-muted">
            {dec(ctx.getValue<number | null>(), 1)}°
          </span>
        ),
      },
      {
        id: 'triggers',
        header: 'H/P/R',
        size: 64,
        enableSorting: false,
        cell: (ctx) => {
          const cell = ctx.row.original;
          return (
            <span className="flex items-center gap-0.5">
              <TriggerChip code="H" state={cell.trigger_habitat} />
              <TriggerChip code="P" state={cell.trigger_presence} />
              <TriggerChip code="R" state={cell.trigger_reports} />
            </span>
          );
        },
      },
      {
        id: 'nearest_locality',
        accessorKey: 'nearest_locality',
        header: 'Nearest locality',
        size: 150,
        cell: (ctx) => {
          const cell = ctx.row.original;
          return (
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="min-w-0 truncate text-muted">
                {cell.nearest_locality ?? '—'}
              </span>
              <span className="num shrink-0 text-2xs text-dim">
                {km(cell.nearest_locality_km)}
              </span>
            </span>
          );
        },
      },
    ],
    [maxExposure],
  );

  const table = useReactTable({
    data: cells,
    columns,
    state: { sorting, columnVisibility },
    onSortingChange: (updater) =>
      onSortingChange(
        typeof updater === 'function' ? updater(sorting) : updater,
      ),
    onColumnVisibilityChange: (updater) =>
      onColumnVisibilityChange(
        typeof updater === 'function' ? updater(columnVisibility) : updater,
      ),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    enableSortingRemoval: false,
  });

  const rows = table.getRowModel().rows;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const virtualiser = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 25,
    overscan: 12,
  });

  const items = virtualiser.getVirtualItems();
  const paddingTop = items.length > 0 ? (items[0]?.start ?? 0) : 0;
  const paddingBottom =
    items.length > 0
      ? virtualiser.getTotalSize() - (items[items.length - 1]?.end ?? 0)
      : 0;

  if (cells.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center">
        <p className="text-xs leading-snug text-dim">
          No cell matches the current filter. Clear the tier filter or the
          search to see the full register.
        </p>
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="h-full overflow-auto">
      <table className="w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-panel-2">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b border-line-2">
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const sortable = header.column.getCanSort();
                return (
                  <th
                    key={header.id}
                    style={{ width: header.getSize() }}
                    className="px-2 py-1.5 text-left align-middle"
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="flex w-full items-center gap-1 text-2xs font-semibold uppercase tracking-wider text-muted hover:text-text"
                        title={`Sort by ${String(header.column.columnDef.header)}`}
                      >
                        <span className="truncate">
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                        </span>
                        {sorted === 'asc' ? (
                          <ArrowUp size={9} className="shrink-0 text-forest" />
                        ) : sorted === 'desc' ? (
                          <ArrowDown size={9} className="shrink-0 text-forest" />
                        ) : (
                          <ChevronsUpDown
                            size={9}
                            className="shrink-0 text-dim/60"
                          />
                        )}
                      </button>
                    ) : (
                      <span className="text-2xs font-semibold uppercase tracking-wider text-muted">
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {paddingTop > 0 ? (
            <tr style={{ height: paddingTop }} aria-hidden>
              <td colSpan={columns.length} />
            </tr>
          ) : null}
          {items.map((item) => {
            const row = rows[item.index];
            if (!row) return null;
            const isSelected = row.original.cell_id === selected;
            return (
              <tr
                key={row.id}
                data-testid="register-row"
                onClick={() => onSelect(row.original.cell_id)}
                className={cn(
                  'cursor-pointer border-b border-line/60',
                  isSelected
                    ? 'bg-panel-3'
                    : item.index % 2 === 1
                      ? 'bg-panel-2/35 hover:bg-panel-2'
                      : 'hover:bg-panel-2',
                )}
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    style={{ width: cell.column.getSize() }}
                    className="max-w-0 truncate px-2 py-1 align-middle"
                  >
                    {flexRender(
                      cell.column.columnDef.cell,
                      cell.getContext(),
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
          {paddingBottom > 0 ? (
            <tr style={{ height: paddingBottom }} aria-hidden>
              <td colSpan={columns.length} />
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
