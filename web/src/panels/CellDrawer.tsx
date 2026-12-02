import { useNavigate } from 'react-router-dom';
import { BellPlus, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { coord, dec, int, km, pct, signed } from '@/lib/format';
import type { CellCollection, CellProps } from '@/lib/schema';
import type { Incident, TriggerDef } from '@/lib/reference';
import { TIER_CHIP, TIER_TEXT } from '@/lib/tiers';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { StatusChip, TriggerChip } from '@/components/ui';
import { CellMiniMap } from './CellMiniMap';

/**
 * Detail drawer for one cell: the full attribute profile, a locator map,
 * trigger status with the pending feeds named, the distance to the nearest
 * documented incident, and the handoff into the alert composer.
 */

interface Props {
  cell: CellProps;
  collection: CellCollection;
  incidents: Incident[];
  triggers: TriggerDef[];
  onClose: () => void;
}

export function CellDrawer({
  cell,
  collection,
  incidents,
  triggers,
  onClose,
}: Props) {
  const navigate = useNavigate();

  const nearestIncident = incidents.find(
    (i) => i.incident_id === cell.nearest_incident,
  );

  const attributes: {
    label: string;
    value: string;
    note?: string;
    muted?: boolean;
  }[] = [
    {
      label: 'Exposure',
      value: `${dec(cell.exposure, 1)} / 100`,
      note:
        cell.exposure_rank != null
          ? `rank ${cell.exposure_rank} of 685`
          : undefined,
    },
    { label: 'Interface index', value: dec(cell.interface, 3), note: '4 × forest × built-up' },
    {
      label: 'NDVI change',
      value: cell.ndvi_loss == null ? 'no data' : signed(cell.ndvi_loss, 4),
      note: cell.ndvi_loss == null ? 'water or bare rock' : 'dry season 22/23 → 25/26',
      muted: cell.ndvi_loss == null,
    },
    { label: 'Forest cover', value: pct(cell.forest), note: 'ESA WorldCover class 10' },
    { label: 'Built-up', value: pct(cell.builtup), note: 'WorldCover class 50' },
    { label: 'People / km²', value: int(cell.people), note: 'WorldPop 2020' },
    { label: 'Mean pop / 100 m px', value: dec(cell.pop, 2), note: 'WorldPop 2020' },
    { label: 'Mean slope', value: `${dec(cell.slope, 2)}°`, note: 'SRTM 30 m' },
    {
      label: 'Movement resistance',
      value: dec(cell.resistance, 1),
      note: 'modelled, not field-verified',
    },
  ];

  return (
    <aside
      data-testid="cell-drawer"
      className="flex h-full min-h-0 w-full flex-col border-l border-line bg-panel"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <span className="num text-sm font-semibold text-text">
          {cell.cell_id}
        </span>
        <span className={cn('chip shrink-0', TIER_CHIP[cell.tier])}>
          {cell.tier_label}
        </span>
        <span className="num min-w-0 flex-1 truncate text-2xs text-dim">
          grid {cell.grid_ref}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close cell detail"
          className="shrink-0 text-dim hover:text-text"
        >
          <X size={13} aria-hidden />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="h-[132px] border-b border-line">
          <ErrorBoundary label="Locator map" compact>
            <CellMiniMap cell={cell} collection={collection} />
          </ErrorBoundary>
        </div>

        <div className="num border-b border-line px-3 py-1.5 text-2xs text-dim">
          {coord(cell.lon, cell.lat)}
        </div>

        <section className="border-b border-line px-3 py-2">
          <h3 className="panel-title mb-1.5">Attribute profile</h3>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {attributes.map((row) => (
              <div key={row.label} className="min-w-0">
                <dt className="truncate text-2xs uppercase tracking-wider text-dim/80">
                  {row.label}
                </dt>
                <dd
                  className={cn(
                    'num truncate text-xs',
                    row.muted ? 'italic text-dim' : 'font-medium text-text',
                  )}
                >
                  {row.value}
                </dd>
                {row.note ? (
                  <dd className="truncate text-2xs text-dim/70" title={row.note}>
                    {row.note}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
          {cell.exposure_partial ? (
            <p className="mt-2 border-l-2 border-amber/50 pl-2 text-2xs leading-snug text-amber/90">
              Partial score. This cell has no NDVI measurement, so the habitat
              term was dropped and the remaining weights renormalised. The null
              is preserved rather than read as zero.
            </p>
          ) : null}
        </section>

        <section className="border-b border-line px-3 py-2">
          <h3 className="panel-title mb-1.5">Escalation triggers</h3>
          <ul className="space-y-1">
            {triggers.map((trigger) => {
              const state =
                trigger.key === 'habitat'
                  ? cell.trigger_habitat
                  : trigger.key === 'presence'
                    ? cell.trigger_presence
                    : cell.trigger_reports;
              return (
                <li
                  key={trigger.key}
                  className="flex min-w-0 items-center gap-2"
                >
                  <TriggerChip code={trigger.code} state={state} />
                  <span className="min-w-0 flex-1 truncate text-2xs text-muted">
                    {trigger.label}
                  </span>
                  <span className="shrink-0 text-2xs">
                    {state === true ? (
                      <span className="text-tier-red">fired</span>
                    ) : state === false ? (
                      <span className="text-dim">not fired</span>
                    ) : (
                      <span className="italic text-dim">no data</span>
                    )}
                  </span>
                  <StatusChip status={trigger.status} className="shrink-0" />
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5 text-2xs leading-snug text-dim">
            Escalation needs 2 of 3. With 1 live, this cell is ranked by
            exposure and held.
          </p>
        </section>

        <section className="border-b border-line px-3 py-2">
          <h3 className="panel-title mb-1.5">Nearest documented incident</h3>
          {nearestIncident ? (
            <div>
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="num shrink-0 text-2xs text-dim">
                  {nearestIncident.date_label}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-text">
                  {nearestIncident.place}
                </span>
                <span className="num shrink-0 text-xs text-muted">
                  {km(cell.nearest_incident_km)}
                </span>
              </div>
              <p className="mt-1 text-2xs leading-snug text-dim">
                {nearestIncident.summary}
              </p>
              {!nearestIncident.in_grid ? (
                <p className="mt-1 text-2xs leading-snug text-amber/90">
                  This event falls outside the analysis grid, so Aarnya does not
                  score it.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-2xs italic text-dim">no data</p>
          )}
        </section>

        <section className="px-3 py-2">
          <h3 className="panel-title mb-1.5">Action</h3>
          <button
            type="button"
            data-testid="draft-alert"
            onClick={() =>
              navigate(
                `/alerts?cell=${encodeURIComponent(cell.cell_id)}&tier=${cell.tier}`,
              )
            }
            className="flex w-full items-center justify-center gap-1.5 border border-line-2 bg-panel-2 px-2 py-1.5 text-xs uppercase tracking-wider text-text hover:bg-panel-3"
          >
            <BellPlus size={12} aria-hidden />
            Draft alert for this cell
          </button>
          <p className="mt-1.5 text-2xs leading-snug text-dim">
            Opens the composer with this cell pre-selected at tier{' '}
            <span className={TIER_TEXT[cell.tier]}>{cell.tier_label}</span>.
            Nothing is sent until an operator confirms it.
          </p>
        </section>
      </div>
    </aside>
  );
}
