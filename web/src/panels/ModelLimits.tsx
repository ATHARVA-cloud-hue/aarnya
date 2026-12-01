import { ArrowRight, CircleDashed } from 'lucide-react';
import { StatusChip } from '@/components/ui';
import { dec } from '@/lib/format';
import type { Forecast } from '@/lib/forecast';

/**
 * Provenance and limitations.
 *
 * Section 10 of the brief in model form: every reason this output should not
 * be acted on as a forecast, stated on the same screen as the output itself
 * rather than in a footnote. Nothing here is softened.
 */

export function ModelLimits({ forecast }: { forecast: Forecast }) {
  const sa = forecast.spatial_autocorrelation;
  const redundant = forecast.collinearity.rows.filter((r) => r.redundant);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-0.5">
      <Limitation
        title="One interval, not a time series"
        body={`The outcome is a single before/after NDVI difference (${forecast.outcome.window}). With one period there is nothing for the model to learn a trend from, so it describes where loss has already happened. It cannot yet say where loss happens next.`}
      />

      <Limitation
        title="Spatial dependence is only partly removed"
        body={`Loss clusters in space (Moran's I ${fmtSigned(sa.outcome.moran_i)}, p ${fmtP(sa.outcome.p)}). After the exogenous OLS the residuals still cluster (${fmtSigned(sa.residual_ols.moran_i)}, p ${fmtP(sa.residual_ols.p)}), and even the spatial lag-X model leaves ${fmtSigned(sa.residual_slx.moran_i)}. Something real and spatial is driving loss that these predictors do not capture.`}
      />

      <Limitation
        title="Collinear predictors, unstable coefficients"
        body={`${redundant.length} of ${forecast.collinearity.rows.length} candidate predictors have VIF > 5 (${redundant
          .slice(0, 4)
          .map((r) => `${r.label} ${dec(r.vif, 1)}`)
          .join(', ')}${redundant.length > 4 ? ', …' : ''}). ${forecast.collinearity.reading}`}
      />

      <Limitation
        title={`${forecast.n_cells_dropped} cells carry no outcome`}
        body={`${forecast.n_cells_scored} of ${forecast.n_cells_total} cells were fitted. The ${forecast.n_cells_dropped} with no NDVI measurement are dropped, not imputed as zero, and they have no fitted value on the map either.`}
      />

      {/* Pending drivers: declared, never fabricated. */}
      <div className="shrink-0 border border-amber/35 bg-amber/5 px-2.5 py-2">
        <div className="flex w-full min-w-0 items-center gap-2">
          <CircleDashed size={12} className="shrink-0 text-amber" aria-hidden />
          <span className="min-w-0 flex-1 text-2xs font-semibold uppercase tracking-wider text-amber">
            Two drivers are not in this model
          </span>
          <StatusChip status="pending" />
        </div>
        <ul className="mt-1.5 space-y-1.5">
          {forecast.pending_drivers.map((p) => (
            <li key={p.driver} className="min-w-0">
              <div className="text-xs text-text">{p.driver}</div>
              <div className="text-2xs leading-snug text-muted">{p.needs}</div>
              <div className="text-2xs italic leading-snug text-dim">
                {p.source}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-2xs leading-snug text-dim">
          They are absent from the ranking above rather than estimated. A driver
          we have not measured contributes nothing to this page.
        </p>
      </div>

      <div className="shrink-0 border border-line bg-panel-2/40 px-2.5 py-2">
        <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
          What would make it predictive
        </div>
        <ul className="mt-1.5 space-y-1">
          {forecast.what_would_make_it_predictive.map((item) => (
            <li key={item} className="flex w-full min-w-0 gap-1.5">
              <ArrowRight
                size={11}
                className="mt-0.5 shrink-0 text-forest"
                aria-hidden
              />
              <span className="min-w-0 flex-1 text-2xs leading-snug text-muted">
                {item}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-2xs leading-snug text-dim">
          The pipeline already takes a replacement grid without a code change.
          When the panel lands, this route becomes a forecaster on the same
          code path.
        </p>
      </div>

      <div className="shrink-0 border-t border-line pt-1.5 text-2xs leading-snug text-dim">
        <span className="uppercase tracking-wider text-muted">
          Implementation
        </span>{' '}
        {forecast.method.implementation} Weights: {forecast.method.weights}.
        Seed {forecast.method.seed}, {sa.permutations} permutations.
      </div>
    </div>
  );
}

function Limitation({ title, body }: { title: string; body: string }) {
  return (
    <div className="shrink-0 border-l-2 border-line-2 pl-2">
      <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
        {title}
      </div>
      <p className="mt-0.5 text-2xs leading-relaxed text-muted">{body}</p>
    </div>
  );
}

function fmtSigned(v: number): string {
  return `${v >= 0 ? '+' : '−'}${dec(Math.abs(v), 3)}`;
}

function fmtP(p: number): string {
  return p <= 0.001 ? '≤ 0.001' : dec(p, 3);
}
