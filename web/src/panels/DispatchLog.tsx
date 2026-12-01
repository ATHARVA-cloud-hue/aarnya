import { cn } from '@/lib/cn';
import { timestamp } from '@/lib/format';
import type { DispatchEntry } from '@/lib/api';
import { TIER_TEXT } from '@/lib/tiers';
import { Empty } from '@/components/ui';

/**
 * The dispatch log: an audit trail, treated as one.
 *
 * Append-only. Every row records when, by whom, at what tier, for which cell,
 * over which channel and provider, and what the provider actually reported.
 * "Prepared" and "sent" are kept distinct, because only one of them means a
 * message reached anybody.
 */

const STATUS_TONE: Record<string, string> = {
  sent: 'text-forest',
  prepared: 'text-amber',
  logged: 'text-dim',
  failed: 'text-tier-red',
};

export function DispatchLog({ entries }: { entries: DispatchEntry[] }) {
  if (entries.length === 0) {
    return (
      <Empty
        label="No dispatches yet"
        detail="Nothing has been sent. This log is seeded with nothing — it fills only when an operator confirms a real alert."
      />
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <table className="w-full border-collapse text-2xs">
        <thead className="sticky top-0 bg-panel-2">
          <tr className="border-b border-line-2 text-dim">
            <th className="px-1.5 py-1 text-left font-semibold uppercase tracking-wider">
              When
            </th>
            <th className="px-1.5 py-1 text-left font-semibold uppercase tracking-wider">
              Tier
            </th>
            <th className="px-1.5 py-1 text-left font-semibold uppercase tracking-wider">
              Cell
            </th>
            <th className="px-1.5 py-1 text-left font-semibold uppercase tracking-wider">
              Channel
            </th>
            <th className="px-1.5 py-1 text-left font-semibold uppercase tracking-wider">
              Operator
            </th>
            <th className="px-1.5 py-1 text-left font-semibold uppercase tracking-wider">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => (
            <tr
              key={entry.id}
              className={cn(
                'border-b border-line/60',
                index % 2 === 1 && 'bg-panel-2/30',
              )}
            >
              <td className="num whitespace-nowrap px-1.5 py-1 text-dim">
                {timestamp(entry.dispatched_at)}
              </td>
              <td
                className={cn(
                  'px-1.5 py-1 uppercase tracking-wider',
                  TIER_TEXT[entry.tier],
                )}
              >
                {entry.tier}
              </td>
              <td className="num px-1.5 py-1 text-muted">
                {entry.cell_id ?? '—'}
              </td>
              <td className="num px-1.5 py-1 text-muted" title={entry.provider}>
                {entry.provider}
              </td>
              <td className="max-w-[90px] truncate px-1.5 py-1 text-muted">
                {entry.operator}
              </td>
              <td
                className={cn(
                  'px-1.5 py-1 uppercase tracking-wider',
                  STATUS_TONE[entry.status] ?? 'text-muted',
                )}
                title={entry.detail ?? undefined}
              >
                {entry.status}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
