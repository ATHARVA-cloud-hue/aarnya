import { AlertTriangle, Check, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { dec } from '@/lib/format';
import type { Forecast } from '@/lib/forecast';

/**
 * The honesty check.
 *
 * This panel exists to stop the model being trusted. Two cross-validations of
 * the same model on the same data, differing only in how the held-out rows are
 * chosen:
 *
 *   RANDOM FOLDS   scatter the test rows among their own neighbours. Because
 *                  habitat loss is spatially clustered (Moran's I +0.36), a
 *                  test cell almost always has a training cell next door, and
 *                  the model scores well by interpolating between them.
 *
 *   SPATIAL BLOCKS hold out a whole 5×5 region. No neighbours to lean on, and
 *                  the score collapses below zero -- worse than predicting the
 *                  regional average.
 *
 * The gap between the two IS the leakage. Showing only the first number would
 * be the statistical equivalent of a fabricated detection.
 */

export function ValidationCheck({ forecast }: { forecast: Forecast }) {
  const { random, spatial, verdict } = forecast.cross_validation;
  const sa = forecast.spatial_autocorrelation;
  const occ = forecast.occurrence_model;
  const scale = 0.6; // R² axis half-range, so ±0.6 fills the bar.

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <Arm
          label={random.label}
          sublabel="Test cells scattered across the grid"
          r2={random.r2}
          rmse={random.rmse}
          folds={random.folds}
          scale={scale}
          good
          note="Looks useful — and leaks."
        />
        <Arm
          label={spatial.label}
          sublabel="A whole region held out at a time"
          r2={spatial.r2}
          rmse={spatial.rmse}
          folds={spatial.folds}
          scale={scale}
          good={false}
          note="Worse than guessing the mean."
        />
      </div>

      <div className="flex shrink-0 items-start gap-2 border border-amber/40 bg-amber/5 px-2.5 py-2">
        <AlertTriangle
          size={13}
          className="mt-px shrink-0 text-amber"
          aria-hidden
        />
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          {verdict}
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="text-2xs leading-relaxed text-muted">
          The two numbers come from the same model, the same data and the same
          685-cell grid. Only the way the held-out rows are chosen differs.
          Random folds leave each test cell surrounded by training cells, and
          with an outcome that clusters in space (Moran&rsquo;s I{' '}
          <span className="num text-text">
            +{dec(forecast.spatial_autocorrelation.outcome.moran_i, 2)}
          </span>
          ) that is close to letting the model read the answer off its
          neighbours. Spatial blocks remove that crutch and ask the question an
          officer would actually ask: what about an area you have never seen?
        </p>
        <p className="mt-2 text-2xs leading-relaxed text-muted">
          A negative R² is not a rounding problem. It means that for a
          held-out region, the single number &ldquo;the average loss across the
          rest of the city&rdquo; beats everything this model has to say.
        </p>

        {/* ---- the clustering that causes the leakage, measured ---- */}
        <Section
          title="Why the leakage exists"
          aside={`Moran's I · ${forecast.spatial_autocorrelation.permutations} permutations`}
        >
          <MoranBar
            label="The outcome itself"
            detail="Measured NDVI loss across the grid"
            moran={sa.outcome}
          />
          <MoranBar
            label="Residuals, exogenous OLS"
            detail="What the drivers leave unexplained"
            moran={sa.residual_ols}
          />
          <MoranBar
            label="Residuals, spatial lag-X"
            detail="After adding W·x spillover terms"
            moran={sa.residual_slx}
          />
          <p className="mt-1.5 text-2xs leading-relaxed text-dim">
            Clustering survives every specification. The drivers in this model
            do not account for why loss happens in patches — which is exactly
            the structure a random fold lets the model exploit and a spatial
            block takes away.
          </p>
        </Section>

        {/* ---- what the model CAN do ---- */}
        <Section
          title="What it does do well"
          aside={`${occ.events} of ${occ.n} cells had a loss event`}
        >
          <div className="flex w-full min-w-0 items-start gap-3">
            <div className="shrink-0">
              <div className="num text-2xl font-semibold leading-none text-forest">
                {dec(occ.auc, 3)}
              </div>
              <div className="mt-0.5 text-2xs uppercase tracking-wider text-dim">
                AUC
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-2xs leading-relaxed text-muted">
                {occ.question} Classifying{' '}
                <span className="text-text">where</span> loss occurred works far
                better than predicting{' '}
                <span className="text-text">how much</span>: an AUC of{' '}
                {dec(occ.auc, 2)} means the model ranks a randomly chosen
                loss cell above a randomly chosen intact one{' '}
                {Math.round(occ.auc * 100)}% of the time, against 50% for a coin
                flip. Pseudo-R²{' '}
                <span className="num text-text">{dec(occ.pseudo_r2, 3)}</span>.
              </p>
              <p className="mt-1 text-2xs leading-relaxed text-dim">
                This is still an in-sample figure on one period. It says the
                landscape conditions separate loss from no-loss; it does not say
                the separation would hold in a region the model has not seen.
              </p>
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-2.5 border-t border-line pt-2">
      <div className="flex w-full min-w-0 items-baseline justify-between gap-2">
        <span className="shrink-0 text-2xs font-semibold uppercase tracking-wider text-muted">
          {title}
        </span>
        <span className="min-w-0 truncate text-2xs text-dim">{aside}</span>
      </div>
      <div className="mt-1.5 space-y-1">{children}</div>
    </div>
  );
}

/**
 * One Moran's I reading as a bar on a 0 to +0.5 scale.
 *
 * Only the positive half is drawn: every value on this page is positive, and
 * a symmetric axis would waste half the width to make that point.
 */
function MoranBar({
  label,
  detail,
  moran,
}: {
  label: string;
  detail: string;
  moran: { moran_i: number; p: number };
}) {
  const width = Math.max(1, Math.min(100, (moran.moran_i / 0.5) * 100));
  return (
    <div className="min-w-0">
      <div className="flex w-full min-w-0 items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-2xs text-text">
          {label}
        </span>
        <span className="num shrink-0 text-2xs font-semibold text-amber">
          +{dec(moran.moran_i, 3)}
        </span>
        <span className="num w-[62px] shrink-0 text-right text-2xs text-dim">
          p {moran.p <= 0.001 ? '≤0.001' : dec(moran.p, 3)}
        </span>
      </div>
      <div className="mt-0.5 flex w-full min-w-0 items-center gap-2">
        <div className="h-1.5 min-w-0 flex-1 bg-panel-3">
          <div className="h-full bg-amber/70" style={{ width: `${width}%` }} />
        </div>
        <span className="w-[150px] shrink-0 truncate text-2xs text-dim">
          {detail}
        </span>
      </div>
    </div>
  );
}

function Arm({
  label,
  sublabel,
  r2,
  rmse,
  folds,
  scale,
  good,
  note,
}: {
  label: string;
  sublabel: string;
  r2: number | null;
  rmse: number | null;
  folds: number;
  scale: number;
  good: boolean;
  note: string;
}) {
  const value = r2 ?? 0;
  const positive = value >= 0;
  // A zero-centred bar: the midpoint is "no better than the fold's mean".
  const width = Math.min(50, (Math.abs(value) / scale) * 50);

  return (
    <div
      className={cn(
        'min-w-0 border px-2.5 py-2',
        good ? 'border-line bg-panel-2/40' : 'border-tier-red/45 bg-tier-red/5',
      )}
    >
      <div className="flex w-full min-w-0 items-center gap-1.5">
        {good ? (
          <Check size={11} className="shrink-0 text-forest" aria-hidden />
        ) : (
          <X size={11} className="shrink-0 text-tier-red" aria-hidden />
        )}
        <span className="min-w-0 flex-1 truncate text-2xs font-semibold uppercase tracking-wider text-muted">
          {label}
        </span>
      </div>
      <div className="mt-0.5 truncate text-2xs text-dim" title={sublabel}>
        {sublabel}
      </div>

      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span
          className={cn(
            'num text-2xl font-semibold leading-none',
            positive ? 'text-forest' : 'text-tier-red',
          )}
        >
          {positive ? '+' : '−'}
          {dec(Math.abs(value), 2)}
        </span>
        <span className="text-2xs text-dim">R²</span>
      </div>

      {/* Zero-centred bar. The centre line is the fold's own mean. */}
      <div className="relative mt-1.5 h-2 w-full bg-panel-3">
        <div
          className="absolute inset-y-0 left-1/2 w-px bg-line-2"
          aria-hidden
        />
        <div
          className={cn(
            'absolute inset-y-0',
            positive ? 'bg-forest/70' : 'bg-tier-red/70',
          )}
          style={
            positive
              ? { left: '50%', width: `${width}%` }
              : { right: '50%', width: `${width}%` }
          }
        />
      </div>
      <div className="mt-0.5 flex justify-between text-2xs text-dim/80">
        <span>−{dec(scale, 1)}</span>
        <span>0</span>
        <span>+{dec(scale, 1)}</span>
      </div>

      <div className="num mt-1.5 text-2xs text-dim">
        RMSE {rmse == null ? '—' : dec(rmse, 4)} · {folds} folds
      </div>
      <div
        className={cn(
          'mt-1 text-2xs leading-snug',
          good ? 'text-dim' : 'text-tier-red/90',
        )}
      >
        {note}
      </div>
    </div>
  );
}
