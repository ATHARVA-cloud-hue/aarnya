import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Loader2,
  RotateCcw,
  Send,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Alert, DispatchResult } from '@/lib/api';
import { describeApiError } from '@/lib/queries';
import type { CellProps, Tier } from '@/lib/schema';
import { TIER_CHIP } from '@/lib/tiers';

/**
 * The alert composer.
 *
 * Two steps, deliberately. Composing produces a *draft* and sends nothing;
 * dispatching requires a named operator to confirm. Section 9 of the build
 * brief requires a human in the loop and section 13 forbids auto-send, so the
 * UI makes that structural rather than advisory -- there is no single button
 * that goes from "nothing" to "message delivered".
 *
 * The message body starts from the verbatim section 9 template, which was
 * written to keep people indoors rather than draw a crowd. It is editable,
 * because an officer on the ground knows things the template does not, and
 * any edit is shown as an edit.
 */

interface Props {
  tier: Tier;
  onTierChange: (tier: Tier) => void;
  cell: CellProps | null;
  cells: CellProps[];
  onCellChange: (cellId: string | null) => void;

  template: string;
  templateLoading: boolean;
  sendsMessage: boolean;

  recipients: string[];
  providers: { provider: string; label: string; configured: boolean }[];

  draft: Alert | null;
  result: DispatchResult | null;
  creating: boolean;
  confirming: boolean;
  error: unknown;

  onCreateDraft: (message: string) => void;
  onConfirm: (operator: string, provider: string) => void;
  onReset: () => void;
}

const TIERS: Tier[] = ['green', 'yellow', 'orange', 'red'];

export function AlertComposer({
  tier,
  onTierChange,
  cell,
  cells,
  onCellChange,
  template,
  templateLoading,
  sendsMessage,
  recipients,
  providers,
  draft,
  result,
  creating,
  confirming,
  error,
  onCreateDraft,
  onConfirm,
  onReset,
}: Props) {
  const [message, setMessage] = useState(template);
  const [operator, setOperator] = useState('');
  const [provider, setProvider] = useState('auto');

  // Re-seed the body whenever the template changes (tier or cell switch),
  // but never while a draft is open -- that would silently discard an edit
  // the operator has already committed to.
  useEffect(() => {
    if (!draft) setMessage(template);
  }, [template, draft]);

  const edited = useMemo(
    () => message.trim() !== template.trim(),
    [message, template],
  );

  const topCells = useMemo(
    () =>
      [...cells]
        .filter((c) => c.exposure != null)
        .sort((a, b) => (b.exposure ?? 0) - (a.exposure ?? 0))
        .slice(0, 120),
    [cells],
  );

  const canCompose = sendsMessage && message.trim().length > 0;
  const canConfirm = Boolean(draft) && operator.trim().length >= 2;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* ---- tier and cell ---- */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <div className="flex gap-px">
          {TIERS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onTierChange(t)}
              aria-pressed={tier === t}
              disabled={Boolean(draft)}
              className={cn(
                'border px-2 py-1 text-2xs font-semibold uppercase tracking-wider transition-colors disabled:opacity-50',
                tier === t
                  ? TIER_CHIP[t]
                  : 'border-line text-dim hover:border-line-2 hover:text-muted',
              )}
            >
              {t}
            </button>
          ))}
        </div>

        <label className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="shrink-0 text-2xs uppercase tracking-wider text-dim">
            Cell
          </span>
          <select
            value={cell?.cell_id ?? ''}
            onChange={(e) => onCellChange(e.target.value || null)}
            disabled={Boolean(draft)}
            aria-label="Cell for this alert"
            className="min-w-0 flex-1 border border-line bg-bg px-1.5 py-1 text-xs text-text outline-none disabled:opacity-50"
          >
            <option value="">— none —</option>
            {topCells.map((c) => (
              <option key={c.cell_id} value={c.cell_id}>
                {c.cell_id} · {c.tier_label} ·{' '}
                {c.nearest_locality ?? 'unnamed'} ·{' '}
                {c.exposure?.toFixed(1)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* ---- GREEN: nothing is sent ---- */}
      {!sendsMessage ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 border border-dashed border-line px-6 text-center">
          <span className={cn('chip', TIER_CHIP.green)}>Green</span>
          <p className="max-w-sm text-xs leading-relaxed text-muted">
            A leopard deep inside the park is normal. GREEN is logged and
            nobody is notified — there is no message to compose.
          </p>
          <p className="max-w-sm text-2xs leading-relaxed text-dim">
            Silence is the correct response. If Aarnya alerted on every
            appearance, it would create the crowds that actually get people and
            leopards killed.
          </p>
        </div>
      ) : (
        <>
          {/* ---- message ---- */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-baseline justify-between gap-2 pb-1">
              <span className="text-2xs uppercase tracking-wider text-dim">
                Message
              </span>
              <span className="flex items-center gap-2">
                {edited ? (
                  <span className="text-2xs text-amber">
                    edited from the template
                  </span>
                ) : (
                  <span className="text-2xs text-dim">
                    verbatim section 9 template
                  </span>
                )}
                {edited && !draft ? (
                  <button
                    type="button"
                    onClick={() => setMessage(template)}
                    className="flex items-center gap-1 text-2xs text-dim hover:text-text"
                  >
                    <RotateCcw size={9} aria-hidden />
                    reset
                  </button>
                ) : null}
              </span>
            </div>
            <textarea
              value={templateLoading ? 'Loading template…' : message}
              onChange={(e) => setMessage(e.target.value)}
              readOnly={Boolean(draft) || templateLoading}
              aria-label="Alert message"
              spellCheck={false}
              className={cn(
                'num min-h-0 w-full flex-1 resize-none border border-line bg-bg p-2 text-xs leading-relaxed text-text outline-none',
                draft && 'opacity-70',
              )}
            />
            <p className="shrink-0 pt-1 text-2xs leading-snug text-dim">
              This wording was written to keep people indoors rather than draw
              a crowd. Edit only if you have a specific reason.
            </p>
          </div>

          {/* ---- recipients ---- */}
          <div className="shrink-0 border border-line px-2 py-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xs uppercase tracking-wider text-dim">
                Recipients for {tier}
              </span>
              <span className="num text-2xs text-muted">
                {recipients.length} group(s)
              </span>
            </div>
            <p className="mt-0.5 truncate text-2xs text-muted" title={recipients.join(', ')}>
              {recipients.length > 0 ? recipients.join(' · ') : 'none configured'}
            </p>
          </div>

          {/* ---- step 1: compose ---- */}
          {!draft ? (
            <button
              type="button"
              data-testid="create-draft"
              disabled={!canCompose || creating}
              onClick={() => onCreateDraft(message)}
              className="flex shrink-0 items-center justify-center gap-1.5 border border-line-2 bg-panel-2 px-3 py-2 text-xs uppercase tracking-wider text-text hover:bg-panel-3 disabled:opacity-50"
            >
              {creating ? (
                <Loader2 size={12} className="animate-spin" aria-hidden />
              ) : null}
              Create draft
            </button>
          ) : (
            /* ---- step 2: operator confirmation ---- */
            <div
              data-testid="confirm-panel"
              className="shrink-0 border border-amber/45 bg-amber/[0.06] p-2"
            >
              <div className="flex items-center gap-1.5 text-amber">
                <AlertTriangle size={12} className="shrink-0" aria-hidden />
                <span className="text-2xs font-semibold uppercase tracking-wider">
                  Operator confirmation required
                </span>
                <span className="num ml-auto text-2xs text-dim">
                  {draft.public_id}
                </span>
              </div>

              {!result ? (
                <>
                  <p className="mt-1 text-2xs leading-snug text-muted">
                    Nothing has been sent. Aarnya never auto-sends; a named
                    operator must authorise this message, and the dispatch is
                    written to the audit trail.
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <input
                      value={operator}
                      onChange={(e) => setOperator(e.target.value)}
                      placeholder="Operator name or ID"
                      aria-label="Operator name"
                      className="min-w-0 flex-1 border border-line bg-bg px-1.5 py-1 text-xs text-text outline-none placeholder:text-dim/70"
                    />
                    <select
                      value={provider}
                      onChange={(e) => setProvider(e.target.value)}
                      aria-label="Dispatch provider"
                      className="border border-line bg-bg px-1.5 py-1 text-xs text-text outline-none"
                    >
                      <option value="auto">Auto</option>
                      {providers.map((p) => (
                        <option key={p.provider} value={p.provider}>
                          {p.label}
                          {p.configured ? '' : ' (not configured)'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      data-testid="confirm-dispatch"
                      disabled={!canConfirm || confirming}
                      onClick={() => onConfirm(operator.trim(), provider)}
                      className="flex flex-1 items-center justify-center gap-1.5 border border-tier-red/55 bg-tier-red/15 px-3 py-1.5 text-xs uppercase tracking-wider text-tier-red hover:bg-tier-red/25 disabled:opacity-40"
                    >
                      {confirming ? (
                        <Loader2 size={12} className="animate-spin" aria-hidden />
                      ) : (
                        <Send size={12} aria-hidden />
                      )}
                      Confirm and dispatch
                    </button>
                    <button
                      type="button"
                      onClick={onReset}
                      className="border border-line px-2.5 py-1.5 text-xs uppercase tracking-wider text-muted hover:text-text"
                    >
                      Discard
                    </button>
                  </div>
                </>
              ) : (
                <DispatchOutcome result={result} onReset={onReset} />
              )}
            </div>
          )}
        </>
      )}

      {error ? (
        <p
          role="alert"
          className="shrink-0 border border-tier-red/40 bg-tier-red/[0.07] px-2 py-1 text-2xs leading-snug text-tier-red"
        >
          {describeApiError(error)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * What actually happened. The status words are exact: a deep link reports
 * "prepared", never "sent", because at that point a human still has to press
 * send inside WhatsApp and nothing has been delivered.
 */
function DispatchOutcome({
  result,
  onReset,
}: {
  result: DispatchResult;
  onReset: () => void;
}) {
  const { dispatch } = result;
  const tone =
    dispatch.status === 'sent'
      ? 'text-forest'
      : dispatch.status === 'failed'
        ? 'text-tier-red'
        : 'text-amber';

  return (
    <div className="mt-1">
      <div className="flex items-center gap-1.5">
        <Check size={12} className={cn('shrink-0', tone)} aria-hidden />
        <span className={cn('text-2xs font-semibold uppercase tracking-wider', tone)}>
          {dispatch.status}
        </span>
        <span className="num text-2xs text-dim">via {dispatch.provider}</span>
      </div>
      <p className="mt-1 text-2xs leading-snug text-muted">{dispatch.detail}</p>
      {dispatch.recipients.length > 0 ? (
        <p className="mt-0.5 truncate text-2xs text-dim">
          {dispatch.recipients.join(' · ')}
        </p>
      ) : null}
      {dispatch.link ? (
        <a
          href={dispatch.link}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-1.5 flex items-center justify-center gap-1.5 border border-forest/50 bg-forest/10 px-3 py-1.5 text-xs uppercase tracking-wider text-forest hover:bg-forest/20"
        >
          <ExternalLink size={12} aria-hidden />
          Open in WhatsApp to send
        </a>
      ) : null}
      <button
        type="button"
        onClick={onReset}
        className="mt-1.5 w-full border border-line px-2.5 py-1 text-2xs uppercase tracking-wider text-muted hover:text-text"
      >
        Compose another
      </button>
    </div>
  );
}
