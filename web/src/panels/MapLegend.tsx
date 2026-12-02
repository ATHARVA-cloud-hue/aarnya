import { cn } from '@/lib/cn';
import { OPERATIONAL_THEMES, THEMES, type Theme } from '@/components/CellMap';
import { dec, ordinal } from '@/lib/format';
import type { Meta } from '@/lib/schema';

/**
 * Thematic layer switcher and legend.
 *
 * The legend states the percentile basis of the tier cut-offs openly, because
 * section 10 of the brief requires anyone to be able to check the thresholds
 * Aarnya is using. The "no data" swatch is always present: four cells have no
 * NDVI measurement and they must read as unmeasured, not as a low value.
 */

interface Props {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  meta: Meta;
  basemap: boolean;
  onBasemapToggle: () => void;
  sites: boolean;
  onSitesToggle: () => void;
}

export function MapLegend({
  theme,
  onThemeChange,
  meta,
  basemap,
  onBasemapToggle,
  sites,
  onSitesToggle,
}: Props) {
  const def = THEMES.find((t) => t.key === theme) ?? THEMES[0]!;
  const cutoffs = meta.tier_cutoffs;

  return (
    <div className="shrink-0 space-y-1 border-t border-line p-2">
      {/* Five themes on one row, so the legend costs the map as little
          height as possible. */}
      <div className="flex gap-px">
        {OPERATIONAL_THEMES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => onThemeChange(t.key)}
            aria-pressed={theme === t.key}
            title={t.unit}
            className={cn(
              'min-w-0 flex-1 truncate border px-1 py-1 text-2xs uppercase tracking-wider transition-colors',
              theme === t.key
                ? 'border-forest/50 bg-forest/10 text-forest'
                : 'border-line text-muted hover:border-line-2 hover:text-text',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-2xs text-dim">
            {def.unit}
          </span>
          {theme === 'tier' ? (
            <span className="num shrink-0 text-2xs text-dim">
              {ordinal(cutoffs.percentiles.yellow)} /{' '}
              {ordinal(cutoffs.percentiles.orange)} /{' '}
              {ordinal(cutoffs.percentiles.red)} pct
            </span>
          ) : null}
        </div>

        <div className="mt-1 flex gap-px">
          {def.stops.map((stop) => (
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
          {/*
            A dedicated swatch for cells with no measurement. Four cells have
            no NDVI value and they must never read as "measured, and low".
          */}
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

        {theme === 'tier' ? (
          <p className="num mt-1 text-2xs leading-snug text-dim">
            Watch ≥ {dec(cutoffs.yellow, 1)} · Elevated ≥{' '}
            {dec(cutoffs.orange, 1)} · Priority ≥ {dec(cutoffs.red, 1)}
          </p>
        ) : null}
      </div>

      <div className="flex items-center gap-3 border-t border-line pt-1">
        <Toggle
          label="Basemap"
          on={basemap}
          onChange={onBasemapToggle}
          hint="Raster basemap. The cells render with or without it."
        />
        <Toggle
          label="Documented sites"
          on={sites}
          onChange={onSitesToggle}
          hint="Four events from the WCS two-year report. Hollow markers fall outside the grid."
        />
      </div>
    </div>
  );
}

function Toggle({
  label,
  on,
  onChange,
  hint,
}: {
  label: string;
  on: boolean;
  onChange: () => void;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      aria-pressed={on}
      title={hint}
      className="flex items-center gap-1.5 text-2xs uppercase tracking-wider text-muted hover:text-text"
    >
      <span
        className={cn(
          'inline-flex h-2.5 w-2.5 items-center justify-center border',
          on ? 'border-forest bg-forest/80' : 'border-line-2 bg-transparent',
        )}
        aria-hidden
      />
      {label}
    </button>
  );
}
