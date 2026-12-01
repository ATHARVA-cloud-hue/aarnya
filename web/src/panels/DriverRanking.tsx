import { cn } from '@/lib/cn';
import { dec } from '@/lib/format';
import type { Driver, Importance } from '@/lib/forecast';

/**
 * The driver ranking.
 *
 * Two readings of the same model, side by side, because they disagree and the
 * disagreement is informative:
 *
 *  - IMPORTANCE is how much accuracy is lost when a predictor is shuffled. It
 *    is model-agnostic and survives collinearity, so it is the ranking to
 *    trust. It has no sign.
 *  - BETA is the standardised coefficient. It carries direction, which is what
 *    makes it worth showing, but several predictors here have VIF > 5, so the
 *    individual magnitudes are unstable.
 *
 * Importance drives the row order; the beta bar shows which way each driver
 * pushes.
 */

interface Props {
  drivers: Driver[];
  importance: Importance[];
  /** Rendered under the rows: the negative built-up explanation. */
  children?: React.ReactNode;
}

export function DriverRanking({ drivers, importance, children }: Props) {
  const byName = new Map(drivers.map((d) => [d.name, d]));
  const maxImportance = Math.max(...importance.map((i) => i.importance), 0.001);
  const maxBeta = Math.max(...drivers.map((d) => Math.abs(d.beta)), 0.001);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 items-baseline justify-between gap-2 text-2xs text-dim">
        <span className="uppercase tracking-wider">
          Ranked by permutation importance
        </span>
        <span>
          <span className="text-muted">bar</span> = importance ·{' '}
          <span className="text-muted">β</span> = standardised coefficient
        </span>
      </div>

      {/*
        The rows share the available height rather than stacking at the top:
        a ranked list with a column of dead space under it reads as a loading
        failure, and the panel has a fixed height to fill.
      */}
      <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden pr-0.5">
        {importance.map((row, index) => {
          const driver = byName.get(row.name);
          const beta = driver?.beta ?? 0;
          const increases = beta > 0;
          return (
            <li
              key={row.name}
              className="flex min-h-0 min-w-0 flex-1 flex-col justify-center border border-line bg-panel-2/40 px-2 py-1.5"
            >
              <div className="flex w-full min-w-0 items-baseline gap-2">
                <span className="num w-3 shrink-0 text-2xs text-dim">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-text">
                  {row.label}
                </span>
                <span
                  className={cn(
                    'num shrink-0 text-2xs font-semibold',
                    increases ? 'text-tier-red' : 'text-forest',
                  )}
                  title={
                    increases
                      ? 'Higher values go with MORE habitat loss'
                      : 'Higher values go with LESS habitat loss'
                  }
                >
                  β {beta > 0 ? '+' : '−'}
                  {dec(Math.abs(beta), 2)}
                </span>
                {driver && !driver.significant ? (
                  <span
                    className="shrink-0 text-2xs italic text-dim"
                    title={`p = ${dec(driver.p, 3)}: not distinguishable from zero at the 5% level`}
                  >
                    n.s.
                  </span>
                ) : null}
              </div>

              {/* Importance bar, with the +/- 1 SD spread of the 20 shuffles. */}
              <div className="mt-1 flex w-full min-w-0 items-center gap-2">
                <div className="relative h-1.5 min-w-0 flex-1 bg-panel-3">
                  <div
                    className={cn(
                      'h-full',
                      increases ? 'bg-tier-red/80' : 'bg-forest/80',
                    )}
                    style={{
                      width: `${Math.max(2, (row.importance / maxImportance) * 100)}%`,
                    }}
                  />
                  <div
                    className="absolute top-0 h-1.5 border-x border-text/35"
                    style={{
                      left: `${Math.max(0, ((row.importance - row.std) / maxImportance) * 100)}%`,
                      width: `${Math.min(100, ((2 * row.std) / maxImportance) * 100)}%`,
                    }}
                    aria-hidden
                  />
                </div>
                <span className="num shrink-0 text-2xs text-muted">
                  {dec(row.importance, 3)}
                </span>
                <span
                  className="w-[46px] shrink-0 text-right text-2xs text-dim"
                  title="Direction of the standardised coefficient"
                >
                  {increases ? 'increases' : 'reduces'}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      {/* The beta scale is referenced above; state it once rather than
          repeating a unit on every row. */}
      <p className="shrink-0 text-2xs leading-snug text-dim">
        β is per +1 standard deviation, exogenous specification, HC3-robust
        standard errors. Largest |β| is {dec(maxBeta, 2)}.
      </p>

      {children}
    </div>
  );
}
