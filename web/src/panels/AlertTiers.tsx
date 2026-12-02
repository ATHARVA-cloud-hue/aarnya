import { cn } from '@/lib/cn';
import { int } from '@/lib/format';
import type { Tier } from '@/lib/schema';
import { TIER_BAR, TIER_CHIP, TIER_TEXT } from '@/lib/tiers';
import type { Doctrine } from '@/lib/reference';

/**
 * Alert tiers with live counts and one line of doctrine each.
 *
 * The counts are cell counts from the exposure distribution, not alerts
 * issued -- Aarnya has dispatched nothing, and saying "21 red" must not read
 * as "21 alerts sent". The header says so explicitly.
 */

interface Props {
  doctrine: Doctrine[];
  counts: Record<Tier, number>;
  total: number;
  onFilter?: (tier: Tier) => void;
  activeFilter?: Tier[];
}

export function AlertTiers({
  doctrine,
  counts,
  total,
  onFilter,
  activeFilter = [],
}: Props) {
  // Severity first: a red row at the top is what an operator scans for.
  const ordered = [...doctrine].reverse();

  return (
    <ul className="flex h-full min-h-0 flex-col gap-1">
      {ordered.map((row) => {
        const count = counts[row.tier] ?? 0;
        const share = total > 0 ? (count / total) * 100 : 0;
        const active = activeFilter.includes(row.tier);
        return (
          // `min-w-0` matters here: a flex item defaults to min-width:auto,
          // which lets the long condition text widen the row past its column
          // instead of truncating inside it.
          <li key={row.tier} className="min-h-0 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onFilter?.(row.tier)}
              aria-pressed={active}
              className={cn(
                'flex h-full w-full min-w-0 flex-col justify-center gap-0.5 overflow-hidden border px-2 py-1 text-left transition-colors',
                active
                  ? 'border-line-2 bg-panel-2'
                  : 'border-line hover:bg-panel-2/60',
              )}
            >
              {/*
                `w-full` is load-bearing: Chromium shrink-wraps the contents
                of a <button> with display:flex, so a child relying on
                align-items:stretch sizes to max-content and pushes the count
                out of the column instead of truncating.
              */}
              <div className="flex w-full min-w-0 items-center gap-2">
                <span className={cn('chip shrink-0', TIER_CHIP[row.tier])}>
                  {row.label}
                </span>
                <span
                  className="min-w-0 flex-1 truncate text-2xs text-muted"
                  title={row.condition}
                >
                  {row.condition}
                </span>
                <span
                  className={cn(
                    'num shrink-0 text-md font-semibold',
                    TIER_TEXT[row.tier],
                  )}
                >
                  {int(count)}
                </span>
              </div>

              <div className="h-1 w-full bg-panel-3">
                <div
                  className={cn('h-full', TIER_BAR[row.tier])}
                  style={{ width: `${Math.max(0.6, share)}%` }}
                />
              </div>

              <div className="flex w-full min-w-0 items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-2xs leading-snug text-dim">
                  {row.notify}
                </span>
                {!row.sends_message ? (
                  <span className="shrink-0 text-2xs italic text-dim/80">
                    no message sent
                  </span>
                ) : null}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
