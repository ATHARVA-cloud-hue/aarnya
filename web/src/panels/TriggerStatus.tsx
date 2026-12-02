import { ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/cn';
import { StatusChip } from '@/components/ui';
import { int } from '@/lib/format';
import type { Meta } from '@/lib/schema';
import type { TriggerDef } from '@/lib/reference';

/**
 * Escalation triggers, with live/pending status per trigger.
 *
 * The honest headline of the whole system lives here: only 1 of 3 triggers is
 * live, the rule needs 2 of 3, and so Aarnya holds escalation and ranks by
 * exposure instead. Section 10 of the brief requires that to be displayed as
 * a deliberate design choice, because it is one.
 */

interface Props {
  triggers: TriggerDef[];
  meta: Meta;
  escalationRule: string;
}

export function TriggerStatus({ triggers, meta, escalationRule }: Props) {
  const liveCount = triggers.filter((t) => t.status === 'live').length;

  const firedFor = (key: string): number | null => {
    if (key === 'habitat') return meta.triggers.habitat.fired;
    if (key === 'presence') return meta.triggers.presence.fired;
    if (key === 'reports') return meta.triggers.reports.fired;
    return null;
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {/*
        All three triggers must always be visible: the fact that two of them
        are pending is the honest headline of the system, not a detail to be
        scrolled past. The rows share the available height rather than
        overflowing.
      */}
      <ul className="flex min-h-0 flex-1 flex-col gap-1">
        {triggers.map((trigger) => {
          const fired = firedFor(trigger.key);
          const live = trigger.status === 'live';
          return (
            <li
              key={trigger.key}
              className={cn(
                'flex min-h-0 min-w-0 flex-1 flex-col justify-center overflow-hidden border px-2 py-0.5',
                live ? 'border-line-2 bg-panel-2' : 'border-line border-dashed',
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'flex h-[18px] w-[18px] shrink-0 items-center justify-center border text-2xs font-bold',
                    live
                      ? 'border-tier-red/55 bg-tier-red/15 text-tier-red'
                      : 'border-line border-dashed text-dim',
                  )}
                >
                  {trigger.code}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-text">
                  {trigger.label}
                </span>
                {fired != null ? (
                  <span className="num shrink-0 text-xs font-semibold text-tier-red">
                    {int(fired)}
                    <span className="ml-1 text-2xs font-normal text-dim">
                      cells
                    </span>
                  </span>
                ) : (
                  <span className="shrink-0 text-2xs italic text-dim">
                    no data
                  </span>
                )}
                <StatusChip status={trigger.status} className="shrink-0" />
              </div>
              {/*
                One supporting line per row, so all three triggers always fit
                without clipping. For a live trigger the rule is what matters;
                for a pending one, what is blocking it is what matters.
              */}
              {live ? (
                <div
                  className="num truncate pl-[26px] text-2xs leading-tight text-muted"
                  title={trigger.detail}
                >
                  {trigger.rule}
                </div>
              ) : (
                <div
                  className="truncate pl-[26px] text-2xs italic leading-tight text-dim"
                  title={`${trigger.rule} — ${trigger.detail}`}
                >
                  {trigger.detail}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div
        className="shrink-0 border border-amber/40 bg-amber/[0.07] px-2 py-1.5"
        title={escalationRule}
      >
        <div className="flex items-center gap-1.5 text-amber">
          <ShieldAlert size={12} className="shrink-0" aria-hidden />
          <span className="text-2xs font-semibold uppercase tracking-wider">
            Escalation held · {liveCount} of {triggers.length} triggers live
          </span>
        </div>
        <p className="mt-1 text-2xs leading-snug text-muted">
          Needs 2 of 3. Asymmetry rule: no cell goes red on habitat loss plus
          citizen reports alone, without a camera confirmation or a verified
          sighting. Aarnya ranks by exposure instead.
        </p>
      </div>
    </div>
  );
}
