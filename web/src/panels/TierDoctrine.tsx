import { BellOff, Megaphone, Siren, UserCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { int } from '@/lib/format';
import type { Tier } from '@/lib/schema';
import type { Doctrine } from '@/lib/reference';
import { TIER_CHIP, TIER_TEXT } from '@/lib/tiers';

/**
 * The four tier cards with their full doctrine (build brief section 3).
 *
 * This is the most important text in the application. Mumbai's leopards walk
 * past people nightly without incident, and the WCS report is explicit that
 * allowing a leopard undisturbed passage often leads to natural resolution.
 * An over-alerting system is worse than no system, so the restraint built
 * into these tiers is shown in full rather than summarised -- including, for
 * GREEN, the fact that the correct response is to tell nobody.
 */

const ICONS: Record<Tier, LucideIcon> = {
  green: BellOff,
  yellow: UserCheck,
  orange: Megaphone,
  red: Siren,
};

interface Props {
  doctrine: Doctrine[];
  counts: Record<Tier, number>;
  selected: Tier;
  onSelect: (tier: Tier) => void;
}

export function TierDoctrine({
  doctrine,
  counts,
  selected,
  onSelect,
}: Props) {
  // Most severe first: it is what an operator scans for under pressure.
  const ordered = [...doctrine].reverse();

  return (
    <ul className="flex h-full min-h-0 flex-col gap-1.5">
      {ordered.map((row) => {
        const Icon = ICONS[row.tier];
        const active = selected === row.tier;
        return (
          <li key={row.tier} className="min-h-0 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onSelect(row.tier)}
              aria-pressed={active}
              className={cn(
                'flex h-full w-full min-w-0 flex-col gap-1 overflow-hidden border px-2.5 py-2 text-left transition-colors',
                active
                  ? 'border-line-2 bg-panel-2'
                  : 'border-line hover:bg-panel-2/50',
              )}
            >
              <div className="flex w-full min-w-0 items-center gap-2">
                <Icon
                  size={13}
                  className={cn('shrink-0', TIER_TEXT[row.tier])}
                  aria-hidden
                />
                <span className={cn('chip shrink-0', TIER_CHIP[row.tier])}>
                  {row.label}
                </span>
                <span className="min-w-0 flex-1 truncate text-2xs text-muted">
                  {row.condition}
                </span>
                <span
                  className={cn(
                    'num shrink-0 text-sm font-semibold',
                    TIER_TEXT[row.tier],
                  )}
                  title="Cells currently at this tier. Not alerts sent."
                >
                  {int(counts[row.tier] ?? 0)}
                </span>
              </div>

              <dl className="w-full min-w-0 space-y-0.5">
                <div className="flex min-w-0 gap-2">
                  <dt className="w-[58px] shrink-0 text-2xs uppercase tracking-wider text-dim/80">
                    Notify
                  </dt>
                  <dd className="min-w-0 flex-1 text-2xs leading-snug text-text">
                    {row.notify}
                  </dd>
                </div>
                <div className="flex min-w-0 gap-2">
                  <dt className="w-[58px] shrink-0 text-2xs uppercase tracking-wider text-dim/80">
                    Action
                  </dt>
                  <dd className="min-w-0 flex-1 text-2xs leading-snug text-muted">
                    {row.action}
                  </dd>
                </div>
              </dl>

              {!row.sends_message ? (
                <p className="w-full text-2xs italic leading-snug text-dim">
                  No message is generated or sent at this tier.
                </p>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
