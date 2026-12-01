import { cn } from '@/lib/cn';
import { int } from '@/lib/format';

/**
 * The detection funnel.
 *
 * Every figure here is a DESIGN TARGET for the deployed network, not a
 * measurement — no camera is in the field and no frame has been classified.
 * The panel says so at the top and labels each number as projected, because a
 * funnel like this one read as live would be the single most misleading
 * element in the whole system.
 *
 * The shape is the argument: the value of a camera network is not that it
 * sees leopards, it is that it discards 99.7% of what it sees so a human
 * only ever looks at the frames that matter.
 */

export interface FunnelStage {
  label: string;
  value: number;
  unit: string;
  detail: string;
  tone: 'neutral' | 'amber' | 'red';
}

export const FUNNEL: FunnelStage[] = [
  {
    label: 'Frames captured',
    value: 47000,
    unit: 'per season, 12 stations',
    detail:
      'A PIR sensor fires the shutter on motion. Most frames are branches, dogs, monkeys and wind.',
    tone: 'neutral',
  },
  {
    label: 'Leopard captures',
    value: 900,
    unit: 'after MegaDetector',
    detail:
      'On-device classification discards empty frames, people and vehicles. Roughly 2% of the capture volume survives.',
    tone: 'neutral',
  },
  {
    label: 'Near the settlement edge',
    value: 120,
    unit: 'within an interface cell',
    detail:
      'Only captures inside a forest-meets-city cell matter operationally. A leopard deep inside the park is normal.',
    tone: 'amber',
  },
  {
    label: 'Escalated cells',
    value: 0,
    unit: 'awaiting the real feed',
    detail:
      'Presence would become the second escalation trigger. With no camera deployed, this is zero — not estimated.',
    tone: 'red',
  },
];

export function DetectionFunnel() {
  const max = FUNNEL[0]!.value;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <p className="shrink-0 border border-amber/40 bg-amber/5 px-2 py-1.5 text-2xs leading-snug text-amber">
        Design targets for a 12-station deployment, derived from published
        capture rates. <span className="font-semibold">Not measurements.</span>{' '}
        No station is in the field, so the final row is zero rather than an
        estimate.
      </p>

      <ol className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
        {FUNNEL.map((stage, index) => {
          // Log width: a linear bar would render 120 against 47,000 as a
          // hairline and lose the shape of the funnel entirely.
          const width =
            stage.value > 0
              ? Math.max(
                  6,
                  (Math.log10(stage.value + 1) / Math.log10(max + 1)) * 100,
                )
              : 4;
          return (
            <li
              key={stage.label}
              className="min-w-0 shrink-0 border border-line bg-panel-2/40 px-2 py-1.5"
            >
              <div className="flex w-full min-w-0 items-baseline gap-2">
                <span className="num shrink-0 text-2xs text-dim">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-text">
                  {stage.label}
                </span>
                <span
                  className={cn(
                    'num shrink-0 text-sm font-semibold',
                    stage.tone === 'red'
                      ? 'text-tier-red'
                      : stage.tone === 'amber'
                        ? 'text-amber'
                        : 'text-text',
                  )}
                >
                  {int(stage.value)}
                </span>
                <span className="w-[108px] shrink-0 truncate text-right text-2xs text-dim">
                  {stage.unit}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full bg-panel-3">
                <div
                  className={cn(
                    'h-full',
                    stage.tone === 'red'
                      ? 'bg-tier-red/70'
                      : stage.tone === 'amber'
                        ? 'bg-amber/70'
                        : 'bg-forest/70',
                  )}
                  style={{ width: `${width}%` }}
                />
              </div>
              <p className="mt-1 text-2xs leading-snug text-muted">
                {stage.detail}
              </p>
            </li>
          );
        })}
      </ol>

      <p className="shrink-0 text-2xs leading-snug text-dim">
        Bars are log-scaled. The point of the funnel is the discard rate: a
        guard is asked to look at roughly{' '}
        <span className="num text-muted">120</span> frames a season instead of{' '}
        <span className="num text-muted">47,000</span>.
      </p>
    </div>
  );
}
