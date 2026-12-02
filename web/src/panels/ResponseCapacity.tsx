import { cn } from '@/lib/cn';
import { int } from '@/lib/format';
import { fact, factValue, type Reference } from '@/lib/reference';
import type { Channel } from '@/lib/api';
import { StatusChip } from '@/components/ui';

/**
 * Response capacity and dispatch channels.
 *
 * The argument this panel makes: Maharashtra already funds the human half of
 * the response. Junnar Forest Division runs around 400 Primary Rescue Team
 * members and reunited 185 leopard cubs with their mothers over five years.
 * Aarnya does not replace the rescuers -- it tells them where to be, twenty
 * minutes earlier.
 */

interface Props {
  reference: Reference;
  channels: Channel[] | null;
  apiOffline: boolean;
}

export function ResponseCapacity({ reference, channels, apiOffline }: Props) {
  const prt = fact(reference, 'prt_members');
  const cubs = fact(reference, 'cubs_reunited');
  const rescues = fact(reference, 'rescue_operations');

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="grid shrink-0 grid-cols-3 gap-px border border-line bg-line">
        {[
          { label: 'PRT members', value: factValue(prt), note: 'Junnar Division' },
          { label: 'Cubs reunited', value: factValue(cubs), note: 'over 5 years' },
          {
            label: 'Rescues assisted',
            value: factValue(rescues),
            note: '2023–25 project',
          },
        ].map((tile) => (
          <div key={tile.label} className="min-w-0 bg-panel px-2 py-1.5">
            <div className="truncate text-2xs uppercase tracking-wider text-dim">
              {tile.label}
            </div>
            <div className="num mt-0.5 text-lg font-semibold leading-none text-text">
              {tile.value}
            </div>
            <div className="mt-0.5 truncate text-2xs text-dim/80">
              {tile.note}
            </div>
          </div>
        ))}
      </div>

      <p className="shrink-0 border-l-2 border-forest/50 pl-2 text-2xs leading-snug text-muted">
        Maharashtra already funds the human half of the response. Aarnya does
        not replace the rescuers — it tells them where to be, twenty minutes
        earlier.
      </p>

      <div className="min-h-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 pb-1">
          <span className="text-2xs uppercase tracking-wider text-dim">
            Dispatch channels
          </span>
          {apiOffline ? (
            <span className="text-2xs text-amber">API offline</span>
          ) : null}
        </div>

        {apiOffline || !channels ? (
          <p className="text-2xs leading-snug text-dim">
            The API is not reachable, so provider status is unknown. Start it
            with{' '}
            <span className="num text-muted">
              python -m uvicorn api.main:app --port 8000
            </span>
            .
          </p>
        ) : (
          <ul className="space-y-1">
            {channels.map((channel) => (
              <li
                key={channel.provider}
                className="flex min-w-0 items-center gap-2 border border-line px-2 py-1"
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    channel.configured ? 'bg-forest' : 'bg-dim/60',
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-2xs text-text">
                  {channel.label}
                </span>
                <span className="num shrink-0 text-2xs uppercase tracking-wider text-dim">
                  {channel.channel}
                </span>
                <span
                  className={cn(
                    'shrink-0 text-2xs',
                    channel.configured ? 'text-forest' : 'text-dim',
                  )}
                  title={channel.note}
                >
                  {channel.configured ? 'ready' : 'not configured'}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-1.5 text-2xs leading-snug text-dim">
          No credentials are committed. With no provider configured, dispatch
          falls back to a <span className="num text-muted">wa.me</span> deep
          link, which an operator reviews and sends by hand — so Aarnya never
          claims a delivery that did not happen.
        </p>
      </div>

      <div className="shrink-0 border-t border-line pt-1.5">
        <div className="flex items-center gap-2">
          <StatusChip status="live" />
          <span className="text-2xs text-dim">
            Figures from the WCS-India two-year report
          </span>
          <span className="num ml-auto text-2xs text-dim">
            {int(reference.outreach.sessions.length)} outreach sessions on file
          </span>
        </div>
      </div>
    </div>
  );
}
