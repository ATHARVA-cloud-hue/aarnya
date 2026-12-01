import { ArrowDown } from 'lucide-react';
import { dec, int } from '@/lib/format';
import type { Meta } from '@/lib/schema';
import type { Reference } from '@/lib/reference';

/**
 * The six processing steps that turn Sentinel-2 scenes into one number per
 * cell, with what each step does to the data stated beside it.
 *
 * Step 4 is the one that matters for honesty: masking to pixels that were
 * vegetated in the baseline season is what stops bare ground and water
 * producing a false loss signal, and it is also what leaves four cells with
 * no measurement at all. The two facts are the same fact, so the panel says
 * so rather than presenting the nulls as an unexplained gap.
 */

interface Props {
  steps: Reference['ndvi_method_steps'];
  meta: Meta;
}

export function NdviMethod({ steps, meta }: Props) {
  // `stats` is a Record lookup, so it is optional at the type level
  // even though the pipeline always writes it.
  const stats = meta.stats.ndvi_loss;
  if (!stats) return null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1 overflow-y-auto pr-0.5">
      {steps.map((step, index) => (
        <div key={step.step} className="min-w-0">
          <div className="flex w-full min-w-0 gap-2 border border-line bg-panel-2/40 px-2 py-1.5">
            <span className="num mt-px shrink-0 text-2xs font-semibold text-forest">
              {String(step.step).padStart(2, '0')}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-text">
                {step.label}
              </div>
              <p className="mt-0.5 text-2xs leading-snug text-muted">
                {step.detail}
              </p>
              {step.step === 4 ? (
                <p className="mt-1 border-l-2 border-amber/50 pl-1.5 text-2xs leading-snug text-amber/90">
                  This step is also why {meta.null_ndvi_cells.length} cells
                  have no measurement: nothing was vegetated there to begin
                  with, so no valid pixel survives the mask.
                </p>
              ) : null}
            </div>
          </div>
          {index < steps.length - 1 ? (
            <div className="flex justify-center py-px" aria-hidden>
              <ArrowDown size={9} className="text-line-2" />
            </div>
          ) : null}
        </div>
      ))}

      {/* What came out the other end. */}
      <div className="mt-1 shrink-0 border border-forest/35 bg-forest/5 px-2 py-1.5">
        <div className="text-2xs font-semibold uppercase tracking-wider text-forest">
          Output
        </div>
        <div className="mt-1 grid grid-cols-3 gap-2">
          <Out label="Cells measured" value={int(stats.count)} />
          <Out label="Mean change" value={dec(stats.mean, 4)} />
          <Out label="Max loss" value={dec(stats.max, 4)} />
        </div>
        <p className="mt-1 text-2xs leading-snug text-muted">
          One mean NDVI difference per 1 km cell, dry season{' '}
          <span className="text-text">2022/23</span> to{' '}
          <span className="text-text">2025/26</span>. Positive is loss of
          vegetation; negative is gain.
        </p>
      </div>
    </div>
  );
}

function Out({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-2xs uppercase tracking-wider text-dim">
        {label}
      </div>
      <div className="num text-sm font-semibold leading-tight text-text">
        {value}
      </div>
    </div>
  );
}
