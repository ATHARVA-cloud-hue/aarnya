import { useEffect, useState } from 'react';
import { Lock, Plus, RefreshCw, Save, Terminal, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Loading, Panel, StatusChip } from '@/components/ui';
import { dec, int } from '@/lib/format';
import { describeApiError, useGrid, useRecipients } from '@/lib/queries';
import {
  useCreateRecipient,
  useDeleteRecipient,
  usePipelineStatus,
  useRecomputeTiers,
  useThresholds,
  useUpdateThresholds,
} from '@/lib/opsQueries';
import { TIER_LABEL, TIER_ORDER_DESC } from '@/lib/tiers';
import type { Tier } from '@/lib/schema';

/**
 * /admin -- tuning, recipients and pipeline status.
 *
 * The rule that shapes this screen: TUNING MUST NEVER INVALIDATE VALIDATION.
 *
 * The pipeline ships a baseline — 685 cells, tiers 21/55/123/486, 51 habitat
 * triggers, the section 0c figures — which is the reference the test suite
 * compares against. It lives in the source tree and nothing here writes to
 * it. Tuned values live in the operator database, and a recompute rewrites
 * only the operator copy of the tier column.
 *
 * So `python -m pipeline.ingest --validate` stays green after any amount of
 * tuning, and the screen shows the shipped counts beside the tuned ones so
 * divergence is visible rather than silent.
 */

const OPERATOR_KEY = 'netra.operator';

export function Admin() {
  const grid = useGrid();
  const thresholds = useThresholds();
  const recipients = useRecipients();
  const pipeline = usePipelineStatus();
  const update = useUpdateThresholds();
  const recompute = useRecomputeTiers();
  const addRecipient = useCreateRecipient();
  const removeRecipient = useDeleteRecipient();

  const [operator, setOperator] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});

  // Remembering the operator name is a convenience, not a credential: this
  // screen has no authentication and does not pretend to.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(OPERATOR_KEY);
      if (saved) setOperator(saved);
    } catch {
      /* private window, or storage blocked */
    }
  }, []);

  const rememberOperator = (value: string) => {
    setOperator(value);
    try {
      localStorage.setItem(OPERATOR_KEY, value);
    } catch {
      /* non-fatal */
    }
  };

  const named = operator.trim().length >= 2;
  const offline = thresholds.isError || recipients.isError;

  const pendingEdits = Object.entries(edits).filter(([key, raw]) => {
    const current = thresholds.data?.thresholds.find((t) => t.key === key);
    return current != null && raw !== '' && Number(raw) !== current.value;
  });

  const save = () => {
    const values: Record<string, number> = {};
    for (const [key, raw] of pendingEdits) values[key] = Number(raw);
    if (Object.keys(values).length === 0) return;
    update.mutate(
      { values, operator: operator.trim() },
      { onSuccess: () => setEdits({}) },
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- the guarantee, above the controls it governs ---- */}
      <div
        className="flex shrink-0 items-center gap-3 border border-line bg-panel px-3 py-2"
        data-testid="admin-header"
      >
        <Lock size={14} className="shrink-0 text-forest" aria-hidden />
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-muted">
          Settings
        </h1>
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          Tuning never overwrites the shipped validation baseline. Tuned values
          live in the operator database; the baseline stays in the source tree
          as the reference the test suite checks against, so the pipeline
          validates green after any amount of tuning.
        </p>
        <label className="flex shrink-0 items-center gap-1.5 border border-line bg-bg px-1.5 py-1">
          <span className="text-2xs uppercase tracking-wider text-dim">
            Operator
          </span>
          <input
            value={operator}
            onChange={(e) => rememberOperator(e.target.value)}
            placeholder="your name"
            aria-label="Operator name"
            data-testid="operator-name"
            className="w-[150px] bg-transparent text-xs text-text outline-none placeholder:text-dim/70"
          />
        </label>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)_minmax(0,0.88fr)] gap-gap">
        {/* column 1: thresholds + recompute */}
        <Panel
          title="Thresholds"
          bodyClassName="min-h-0 p-2.5"
          aside={
            pendingEdits.length > 0 ? (
              <span className="num text-amber">
                {pendingEdits.length} unsaved
              </span>
            ) : (
              <StatusChip status="live" />
            )
          }
        >
          <ErrorBoundary label="Thresholds" compact>
            {thresholds.isLoading ? (
              <Loading label="Loading thresholds" />
            ) : offline ? (
              <Offline error={thresholds.error} />
            ) : (
              <div className="flex h-full min-h-0 flex-col gap-1.5">
                <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
                  {thresholds.data?.thresholds.map((t) => {
                    const raw = edits[t.key] ?? String(t.value);
                    const dirty = Number(raw) !== t.value && raw !== '';
                    return (
                      <li
                        key={t.key}
                        className="min-w-0 border border-line bg-panel-2/40 px-2 py-1.5"
                      >
                        <div className="flex w-full min-w-0 items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-xs text-text">
                            {t.label ?? t.key}
                          </span>
                          <input
                            type="number"
                            step="any"
                            value={raw}
                            aria-label={t.label ?? t.key}
                            data-testid={`threshold-${t.key}`}
                            onChange={(e) =>
                              setEdits({ ...edits, [t.key]: e.target.value })
                            }
                            className={cn(
                              'num w-[86px] shrink-0 border bg-bg px-1.5 py-0.5 text-right text-xs outline-none',
                              dirty
                                ? 'border-amber/60 text-amber'
                                : 'border-line text-text',
                            )}
                          />
                        </div>
                        <div className="num truncate text-2xs text-dim">
                          {t.key}
                          {t.updated_by ? ` · last set by ${t.updated_by}` : ''}
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <button
                  type="button"
                  onClick={save}
                  disabled={!named || pendingEdits.length === 0 || update.isPending}
                  data-testid="save-thresholds"
                  className="flex shrink-0 items-center justify-center gap-1.5 border border-line px-2 py-1 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text disabled:opacity-40"
                >
                  <Save size={11} aria-hidden />
                  {update.isPending
                    ? 'Saving…'
                    : `Save ${pendingEdits.length || ''} change${pendingEdits.length === 1 ? '' : 's'}`}
                </button>

                <button
                  type="button"
                  onClick={() => recompute.mutate(operator.trim())}
                  disabled={!named || recompute.isPending}
                  data-testid="recompute-tiers"
                  className="flex shrink-0 items-center justify-center gap-1.5 border border-forest/50 bg-forest/10 px-2 py-1.5 text-2xs uppercase tracking-wider text-forest hover:bg-forest/20 disabled:opacity-40"
                >
                  <RefreshCw size={11} aria-hidden />
                  {recompute.isPending ? 'Recomputing…' : 'Recompute tiers'}
                </button>

                {!named ? (
                  <p className="shrink-0 text-2xs leading-snug text-dim">
                    Enter an operator name. Every change is written to the
                    audit trail against it.
                  </p>
                ) : null}
                {update.isError || recompute.isError ? (
                  <p className="shrink-0 text-2xs leading-snug text-tier-red">
                    {describeApiError(update.error ?? recompute.error)}
                  </p>
                ) : null}
              </div>
            )}
          </ErrorBoundary>
        </Panel>

        {/* column 2: the recompute result against the shipped baseline */}
        <Panel
          title="Tuned vs shipped baseline"
          bodyClassName="min-h-0 p-2.5"
          aside={<span className="num">immutable reference</span>}
        >
          <ErrorBoundary label="Baseline comparison" compact>
            <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-0.5">
              {recompute.data ? (
                <div data-testid="recompute-result" className="shrink-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_56px_56px] gap-2 border-b border-line pb-1 text-2xs uppercase tracking-wider text-dim">
                    <span>Tier</span>
                    <span className="text-right">Tuned</span>
                    <span className="text-right">Shipped</span>
                  </div>
                  {TIER_ORDER_DESC.map((tier) => {
                    const tuned = recompute.data.counts[tier] ?? 0;
                    const shipped =
                      recompute.data.baseline.tier_counts[tier] ?? 0;
                    return (
                      <div
                        key={tier}
                        className="grid grid-cols-[minmax(0,1fr)_56px_56px] items-baseline gap-2 border-b border-line/60 py-1 text-2xs"
                      >
                        <span className="truncate text-text">
                          {TIER_LABEL[tier as Tier]}
                        </span>
                        <span
                          className={cn(
                            'num text-right',
                            tuned === shipped ? 'text-text' : 'text-amber',
                          )}
                        >
                          {int(tuned)}
                        </span>
                        <span className="num text-right text-dim">
                          {int(shipped)}
                        </span>
                      </div>
                    );
                  })}
                  <div className="mt-1.5 text-2xs leading-snug text-muted">
                    {int(recompute.data.changed)} cells changed tier. Cut-offs
                    now ≥{dec(recompute.data.cutoffs.red, 2)} /{' '}
                    ≥{dec(recompute.data.cutoffs.orange, 2)} /{' '}
                    ≥{dec(recompute.data.cutoffs.yellow, 2)}. Habitat trigger
                    at {dec(recompute.data.habitat_threshold, 3)} fires in{' '}
                    {int(recompute.data.habitat_fired)} cells against{' '}
                    {int(recompute.data.baseline.habitat_triggers)} shipped.
                  </div>
                  <p className="mt-1 border border-forest/35 bg-forest/5 px-2 py-1.5 text-2xs leading-snug text-muted">
                    {recompute.data.baseline.note}
                  </p>
                </div>
              ) : (
                <div className="shrink-0">
                  <p className="text-2xs leading-relaxed text-muted">
                    Recompute re-derives every cell&rsquo;s tier from the tuned
                    percentiles and writes the result to the operator database.
                    The comparison appears here afterwards.
                  </p>
                  <div className="mt-2 grid grid-cols-[minmax(0,1fr)_56px] gap-2 border-b border-line pb-1 text-2xs uppercase tracking-wider text-dim">
                    <span>Shipped baseline</span>
                    <span className="text-right">Cells</span>
                  </div>
                  {grid.data
                    ? TIER_ORDER_DESC.map((tier) => (
                        <div
                          key={tier}
                          className="grid grid-cols-[minmax(0,1fr)_56px] items-baseline gap-2 border-b border-line/60 py-1 text-2xs"
                        >
                          <span className="truncate text-text">
                            {TIER_LABEL[tier as Tier]}
                          </span>
                          <span className="num text-right text-muted">
                            {int(grid.data?.meta.tier_counts[tier as Tier] ?? 0)}
                          </span>
                        </div>
                      ))
                    : null}
                </div>
              )}

              {/* The write contract, spelled out. This is the claim the
                  panel's title makes, so it is shown rather than asserted. */}
              <div className="shrink-0 grid grid-cols-2 gap-2">
                <div className="min-w-0 border border-amber/35 bg-amber/5 px-2 py-1.5">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-amber">
                    Recompute writes
                  </div>
                  <ul className="mt-1 space-y-0.5 text-2xs leading-snug text-muted">
                    <li>· the tier column in the operator database</li>
                    <li>· the habitat trigger per cell, tri-state preserved</li>
                    <li>· one audit row naming the operator</li>
                  </ul>
                </div>
                <div className="min-w-0 border border-forest/35 bg-forest/5 px-2 py-1.5">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-forest">
                    It never touches
                  </div>
                  <ul className="mt-1 space-y-0.5 text-2xs leading-snug text-muted">
                    <li>· BASELINES in the source tree</li>
                    <li>· cells.geojson or the bundled data files</li>
                    <li>· the measurements themselves — only their ranking</li>
                  </ul>
                </div>
              </div>

              <div className="shrink-0 border border-line bg-panel-2/40 px-2 py-1.5">
                <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
                  Why tuning is allowed at all
                </div>
                <p className="mt-0.5 text-2xs leading-relaxed text-muted">
                  The tier cut-offs are percentiles of the real exposure
                  distribution, so they encode a judgement about how much of
                  the city a division can actually watch, not a fact about
                  leopards. A division with more staff may want the Priority
                  band wider; one with fewer may want it narrower. That
                  judgement belongs to the officer, which is why it is editable
                  here and why the change is attributed in the audit trail.
                </p>
                <p className="mt-1 text-2xs leading-relaxed text-dim">
                  What is not a judgement is the measurement underneath. No
                  control on this screen can change an NDVI value, a population
                  figure or a cell boundary.
                </p>
              </div>

              <p className="shrink-0 border-t border-line pt-1.5 text-2xs leading-relaxed text-dim">
                The shipped baseline is a named entry in{' '}
                <span className="num text-muted">pipeline/ingest.py</span> and
                is asserted by the test suite. Nothing on this screen can write
                to it. If a tuned figure ever needs to become the reference, it
                is added as a NEW baseline entry rather than by editing the
                existing one.
              </p>
            </div>
          </ErrorBoundary>
        </Panel>

        {/* column 3: recipients and pipeline */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="Alert recipients"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
            aside={
              recipients.data ? (
                <span className="num">
                  {recipients.data.groups.length} groups
                </span>
              ) : null
            }
          >
            <ErrorBoundary label="Recipients" compact>
              {recipients.isLoading ? (
                <Loading label="Loading recipients" />
              ) : recipients.isError ? (
                <Offline error={recipients.error} />
              ) : (
                <RecipientList
                  groups={recipients.data?.groups ?? []}
                  operator={operator.trim()}
                  named={named}
                  onAdd={(draft) => addRecipient.mutate(draft)}
                  onRemove={(id) =>
                    removeRecipient.mutate({ id, operator: operator.trim() })
                  }
                  busy={addRecipient.isPending || removeRecipient.isPending}
                />
              )}
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Pipeline"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
          >
            <ErrorBoundary label="Pipeline" compact>
              {pipeline.isLoading ? (
                <Loading label="Loading pipeline status" />
              ) : pipeline.isError ? (
                <Offline error={pipeline.error} />
              ) : pipeline.data ? (
                <div className="flex h-full min-h-0 flex-col gap-1.5">
                  <div className="shrink-0 border border-line bg-panel-2/40 px-2 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <Terminal size={11} className="shrink-0 text-forest" aria-hidden />
                      <span className="num min-w-0 flex-1 truncate text-2xs text-text">
                        {pipeline.data.command}
                      </span>
                    </div>
                    <p className="mt-1 text-2xs leading-snug text-dim">
                      {pipeline.data.note}
                    </p>
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                    <div className="text-2xs font-semibold uppercase tracking-wider text-dim">
                      Last sync per layer
                    </div>
                    {pipeline.data.layers.map((layer) => {
                      const key = String(layer.key);
                      const live = layer.status === 'live';
                      return (
                        <div
                          key={key}
                          className="flex w-full min-w-0 items-baseline gap-2 border-b border-line/50 py-0.5 text-2xs"
                        >
                          <span className="min-w-0 flex-1 truncate text-text">
                            {String(layer.label)}
                          </span>
                          <span
                            className={cn(
                              'num w-[118px] shrink-0 truncate text-right',
                              live ? 'text-dim' : 'text-amber',
                            )}
                          >
                            {layer.last_sync
                              ? String(layer.last_sync).replace('T', ' ').slice(0, 16)
                              : live
                                ? 'bundled'
                                : 'never'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <p className="shrink-0 text-2xs leading-snug text-dim">
                    {pipeline.data.grid_extent}
                  </p>
                </div>
              ) : null}
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function RecipientList({
  groups,
  operator,
  named,
  onAdd,
  onRemove,
  busy,
}: {
  groups: { id: number; tier: Tier; name: string; channel: string; target: string | null; enabled: boolean }[];
  operator: string;
  named: boolean;
  onAdd: (draft: {
    tier: string;
    name: string;
    channel: string;
    target: string;
    enabled: boolean;
    operator: string;
  }) => void;
  onRemove: (id: number) => void;
  busy: boolean;
}) {
  const [tier, setTier] = useState<string>('orange');
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');

  const canAdd = named && name.trim().length >= 2 && target.trim().length >= 2;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5">
        {groups.map((group) => (
          <li
            key={group.id}
            className="flex w-full min-w-0 items-baseline gap-2 border-b border-line/50 py-0.5 text-2xs"
          >
            <span className="num w-[52px] shrink-0 truncate uppercase text-dim">
              {group.tier}
            </span>
            <span className="min-w-0 flex-1 truncate text-text">
              {group.name}
            </span>
            <span className="w-[62px] shrink-0 truncate text-right text-dim">
              {group.channel}
            </span>
            <button
              type="button"
              onClick={() => onRemove(group.id)}
              disabled={!named || busy}
              aria-label={`Remove ${group.name}`}
              className="shrink-0 text-dim hover:text-tier-red disabled:opacity-30"
            >
              <Trash2 size={10} aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <div className="shrink-0 space-y-1 border-t border-line pt-1.5">
        <div className="flex w-full min-w-0 gap-1">
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            aria-label="Recipient tier"
            className="w-[76px] shrink-0 border border-line bg-bg px-1 py-0.5 text-2xs text-text outline-none"
          >
            {TIER_ORDER_DESC.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Group name"
            aria-label="Recipient group name"
            data-testid="recipient-name"
            className="min-w-0 flex-1 border border-line bg-bg px-1.5 py-0.5 text-2xs text-text outline-none placeholder:text-dim/70"
          />
        </div>
        <div className="flex w-full min-w-0 gap-1">
          <input
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Number, group or channel"
            aria-label="Recipient target"
            data-testid="recipient-target"
            className="min-w-0 flex-1 border border-line bg-bg px-1.5 py-0.5 text-2xs text-text outline-none placeholder:text-dim/70"
          />
          <button
            type="button"
            disabled={!canAdd || busy}
            data-testid="add-recipient"
            onClick={() => {
              onAdd({
                tier,
                name: name.trim(),
                channel: 'whatsapp',
                target: target.trim(),
                enabled: true,
                operator,
              });
              setName('');
              setTarget('');
            }}
            className="flex shrink-0 items-center gap-1 border border-line px-1.5 py-0.5 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text disabled:opacity-40"
          >
            <Plus size={10} aria-hidden />
            Add
          </button>
        </div>
      </div>
    </div>
  );
}

function Offline({ error }: { error: unknown }) {
  return (
    <div className="flex h-full flex-col justify-center gap-1.5 text-center">
      <p className="text-2xs leading-snug text-amber">
        The Aarnya API is not running, so this panel is read-only.
      </p>
      <p className="text-2xs leading-snug text-dim">{describeApiError(error)}</p>
      <p className="text-2xs leading-snug text-dim">
        The read screens keep working from the bundled files.
      </p>
    </div>
  );
}
