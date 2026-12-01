import type { ReactNode } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { NO_DATA } from '@/lib/format';
import type { LayerStatus, Tier } from '@/lib/schema';
import { TIER_BAR, TIER_CHIP, TIER_LABEL } from '@/lib/tiers';

/**
 * Shared primitives for the operations-room theme.
 *
 * Flat surfaces, 1px lines, no shadows or gradients (build brief section 7).
 * Saturated colour appears only for tier status and for the live/pending
 * labels that section 10 requires on every data layer.
 */

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

interface PanelProps {
  title: string;
  children: ReactNode;
  /** Right-aligned content in the header: counts, units, a source note. */
  aside?: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Removes body padding, for tables and maps that bleed to the edge. */
  flush?: boolean;
}

export function Panel({
  title,
  children,
  aside,
  className,
  bodyClassName,
  flush,
}: PanelProps) {
  return (
    // `min-w-0` and `overflow-hidden` keep a panel inside its grid track: a
    // long locality name or source string must wrap or clip, never widen the
    // column and push the screen into a horizontal scroll (section 7).
    <section
      className={cn(
        'panel flex min-h-0 min-w-0 flex-col overflow-hidden',
        className,
      )}
    >
      <header className="panel-head shrink-0">
        <h2 className="panel-title truncate">{title}</h2>
        {aside ? (
          <div className="flex shrink-0 items-center gap-2 text-2xs text-dim">
            {aside}
          </div>
        ) : null}
      </header>
      <div
        className={cn(
          'min-h-0 min-w-0 flex-1 overflow-hidden',
          flush ? '' : 'p-3',
          bodyClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Status labels
// ---------------------------------------------------------------------------

/**
 * Live / Pending label. Section 10 of the brief makes this mandatory on every
 * data layer, visibly. "Pending" is not a soft word here: it means the feed
 * requires an RTI application or a data-sharing agreement and is not
 * published anywhere.
 */
export function StatusChip({
  status,
  className,
}: {
  status: LayerStatus;
  className?: string;
}) {
  const live = status === 'live';
  return (
    <span
      className={cn(
        'chip',
        live
          ? 'border-forest/45 bg-forest/10 text-forest'
          : 'border-amber/45 bg-amber/10 text-amber',
        className,
      )}
    >
      <span
        className={cn(
          'inline-block h-1 w-1 rounded-full',
          live ? 'bg-forest' : 'bg-amber',
        )}
        aria-hidden
      />
      {live ? 'Live' : 'Pending'}
    </span>
  );
}

export function TierChip({
  tier,
  label,
  className,
}: {
  tier: Tier;
  label?: string;
  className?: string;
}) {
  return (
    <span className={cn('chip', TIER_CHIP[tier], className)}>
      {label ?? TIER_LABEL[tier]}
    </span>
  );
}

/** A trigger code chip: H, P or R. Tri-state, and "no data" is not "no". */
export function TriggerChip({
  code,
  state,
  title,
}: {
  code: string;
  state: boolean | null;
  title?: string;
}) {
  const style =
    state === true
      ? 'border-tier-red/55 bg-tier-red/15 text-tier-red'
      : state === false
        ? 'border-line text-dim'
        : 'border-line border-dashed text-dim/70';
  return (
    <span
      title={
        title ??
        (state === true
          ? 'Trigger fired'
          : state === false
            ? 'Trigger not fired'
            : 'No data for this trigger')
      }
      className={cn(
        'inline-flex h-[17px] w-[17px] items-center justify-center border text-2xs font-semibold',
        style,
      )}
    >
      {state === null ? '·' : code}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

/** A monospaced value with a label above it. */
export function Stat({
  label,
  value,
  unit,
  note,
  tone,
  className,
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  tone?: 'default' | 'forest' | 'amber' | 'red';
  className?: string;
}) {
  const toneClass =
    tone === 'forest'
      ? 'text-forest'
      : tone === 'amber'
        ? 'text-amber'
        : tone === 'red'
          ? 'text-tier-red'
          : 'text-text';
  return (
    <div className={cn('min-w-0', className)}>
      <div className="truncate text-2xs uppercase tracking-[0.09em] text-dim">
        {label}
      </div>
      <div className="mt-0.5 flex items-baseline gap-1">
        <span className={cn('num text-xl font-semibold leading-none', toneClass)}>
          {value}
        </span>
        {unit ? (
          <span className="text-2xs leading-none text-muted">{unit}</span>
        ) : null}
      </div>
      {note ? (
        <div className="mt-1 truncate text-2xs leading-tight text-dim" title={note}>
          {note}
        </div>
      ) : null}
    </div>
  );
}

/** Inline proportional bar, used in ranked lists and the register table. */
export function Bar({
  value,
  max,
  tier,
  className,
}: {
  value: number | null;
  max: number;
  tier?: Tier;
  className?: string;
}) {
  if (value == null || max <= 0) {
    return (
      <div className={cn('h-1.5 w-full bg-panel-3', className)} aria-hidden />
    );
  }
  const width = Math.max(1, Math.min(100, (value / max) * 100));
  return (
    <div className={cn('h-1.5 w-full bg-panel-3', className)}>
      <div
        className={cn('h-full', tier ? TIER_BAR[tier] : 'bg-forest')}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Async states. Section 11: every async call has loading, empty and error
// states, and no infinite spinners.
// ---------------------------------------------------------------------------

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex h-full min-h-[80px] items-center justify-center gap-2 text-muted">
      <Loader2 size={13} className="animate-spin" aria-hidden />
      <span className="text-xs uppercase tracking-wider">{label}</span>
    </div>
  );
}

export function Empty({
  label,
  detail,
}: {
  label: string;
  detail?: string;
}) {
  return (
    <div className="flex h-full min-h-[80px] flex-col items-center justify-center gap-1 px-4 text-center">
      <span className="text-xs uppercase tracking-wider text-muted">
        {label}
      </span>
      {detail ? (
        <span className="max-w-sm text-xs leading-snug text-dim">{detail}</span>
      ) : null}
    </div>
  );
}

export function Failed({
  label,
  detail,
  onRetry,
}: {
  label: string;
  detail?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex h-full min-h-[80px] flex-col items-center justify-center gap-1.5 px-4 text-center">
      <div className="flex items-center gap-1.5 text-tier-red">
        <AlertCircle size={13} aria-hidden />
        <span className="text-xs uppercase tracking-wider">{label}</span>
      </div>
      {detail ? (
        <span className="max-w-md text-xs leading-snug text-dim">{detail}</span>
      ) : null}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 border border-line px-2 py-0.5 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

/** Renders "no data" in the dim style wherever a value is genuinely absent. */
export function NoData({ className }: { className?: string }) {
  return (
    <span className={cn('text-2xs italic text-dim', className)}>{NO_DATA}</span>
  );
}

/** A short sourced attribution line. */
export function Source({ children }: { children: ReactNode }) {
  return (
    <p className="text-2xs leading-snug text-dim">
      <span className="text-dim/70">Source: </span>
      {children}
    </p>
  );
}
