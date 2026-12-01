import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, StatusChip } from '@/components/ui';
import type { Alert, DispatchResult } from '@/lib/api';
import { int } from '@/lib/format';
import {
  useAlertTemplate,
  useChannels,
  useConfirmAlert,
  useCreateAlert,
  useDispatchLog,
  useGrid,
  useRecipients,
} from '@/lib/queries';
import type { Tier } from '@/lib/schema';
import { useUi } from '@/lib/store';
import { AlertComposer } from '@/panels/AlertComposer';
import { DispatchLog } from '@/panels/DispatchLog';
import { ResponseCapacity } from '@/panels/ResponseCapacity';
import { TierDoctrine } from '@/panels/TierDoctrine';

/**
 * /alerts -- alerts and dispatch.
 *
 * Three columns: the doctrine that governs who gets told, the composer that
 * drafts the message, and the audit trail that records what actually went
 * out. The doctrine sits first and at full width because the restraint it
 * describes is the product, not a disclaimer attached to it.
 *
 * Arrives pre-filled from the register's "Draft alert for this cell" action
 * via `?cell=C123&tier=red`.
 */
export function Alerts() {
  const { data, isLoading, error, refetch } = useGrid();
  const [params, setParams] = useSearchParams();
  const selectCell = useUi((s) => s.selectCell);

  const paramTier = params.get('tier');
  const paramCell = params.get('cell');

  const [tier, setTier] = useState<Tier>(
    paramTier === 'green' ||
      paramTier === 'yellow' ||
      paramTier === 'orange' ||
      paramTier === 'red'
      ? paramTier
      : 'orange',
  );
  const [cellId, setCellId] = useState<string | null>(paramCell);
  const [draft, setDraft] = useState<Alert | null>(null);
  const [result, setResult] = useState<DispatchResult | null>(null);

  const cells = data?.cells ?? [];
  const cell = useMemo(
    () => cells.find((c) => c.cell_id === cellId) ?? null,
    [cells, cellId],
  );

  // Keep the deep link honest: the URL should reflect what is on screen, so
  // an operator can share exactly what they are looking at.
  useEffect(() => {
    const next = new URLSearchParams();
    next.set('tier', tier);
    if (cellId) next.set('cell', cellId);
    setParams(next, { replace: true });
  }, [tier, cellId, setParams]);

  // The register drawer hands over a cell; mirror it into the shared
  // selection so returning to /register or /command keeps the same cell.
  useEffect(() => {
    if (cellId) selectCell(cellId);
  }, [cellId, selectCell]);

  const template = useAlertTemplate(tier, cellId, cell?.nearest_locality);
  const channels = useChannels();
  const recipients = useRecipients(tier);
  const dispatchLog = useDispatchLog();
  const createAlert = useCreateAlert();
  const confirmAlert = useConfirmAlert();

  const reset = useCallback(() => {
    setDraft(null);
    setResult(null);
    createAlert.reset();
    confirmAlert.reset();
  }, [createAlert, confirmAlert]);

  const handleTier = useCallback(
    (next: Tier) => {
      reset();
      setTier(next);
    },
    [reset],
  );

  const handleCell = useCallback(
    (next: string | null) => {
      reset();
      setCellId(next);
    },
    [reset],
  );

  const handleCreate = useCallback(
    (message: string) => {
      createAlert.mutate(
        {
          tier,
          cell_id: cellId,
          locality: cell?.nearest_locality ?? null,
          message,
        },
        { onSuccess: (created) => setDraft(created) },
      );
    },
    [createAlert, tier, cellId, cell],
  );

  const handleConfirm = useCallback(
    (operator: string, provider: string) => {
      if (!draft) return;
      confirmAlert.mutate(
        { publicId: draft.public_id, operator, provider },
        { onSuccess: (outcome) => setResult(outcome) },
      );
    },
    [confirmAlert, draft],
  );

  if (isLoading) return <Loading label="Loading alert doctrine" />;
  if (error || !data) {
    return (
      <Failed
        label="Alerts could not be loaded"
        detail={
          error?.message ??
          'Run the pipeline first: python pipeline/ingest.py --validate'
        }
        onRetry={refetch}
      />
    );
  }

  const { meta, reference } = data;
  const apiOffline = Boolean(channels.error);
  const doctrine = reference.tier_doctrine.find((d) => d.tier === tier);
  const sendsMessage = doctrine?.sends_message ?? true;

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- restraint doctrine, stated once, at the top ---- */}
      <div className="flex shrink-0 items-start gap-3 border border-line bg-panel px-3 py-2">
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-muted">
          Alerting doctrine
        </h1>
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          {reference.restraint_doctrine}
        </p>
        <span className="shrink-0 text-2xs text-dim">
          No auto-send · operator confirms every message
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[330px_minmax(0,1fr)_330px] gap-gap xl:grid-cols-[380px_minmax(0,1fr)_380px]">
        {/* ---- column 1: doctrine ---- */}
        <Panel
          title="Alert tiers · full doctrine"
          bodyClassName="min-h-0 p-2"
          aside={<span className="num">{int(cells.length)} cells</span>}
        >
          <ErrorBoundary label="Tier doctrine" compact>
            <TierDoctrine
              doctrine={reference.tier_doctrine}
              counts={{
                green: meta.tier_counts.green ?? 0,
                yellow: meta.tier_counts.yellow ?? 0,
                orange: meta.tier_counts.orange ?? 0,
                red: meta.tier_counts.red ?? 0,
              }}
              selected={tier}
              onSelect={handleTier}
            />
          </ErrorBoundary>
        </Panel>

        {/* ---- column 2: composer ---- */}
        <Panel
          title="Alert composer"
          bodyClassName="min-h-0 p-2"
          aside={
            <>
              {cell ? (
                <span className="num">{cell.cell_id}</span>
              ) : (
                <span>no cell selected</span>
              )}
              <StatusChip status="live" />
            </>
          }
        >
          <ErrorBoundary label="Alert composer" compact>
            <AlertComposer
              tier={tier}
              onTierChange={handleTier}
              cell={cell}
              cells={cells}
              onCellChange={handleCell}
              template={template.data?.message ?? ''}
              templateLoading={template.isLoading}
              sendsMessage={sendsMessage}
              recipients={(recipients.data?.groups ?? []).map((g) => g.name)}
              providers={channels.data?.channels ?? []}
              draft={draft}
              result={result}
              creating={createAlert.isPending}
              confirming={confirmAlert.isPending}
              error={
                createAlert.error ?? confirmAlert.error ?? template.error ?? null
              }
              onCreateDraft={handleCreate}
              onConfirm={handleConfirm}
              onReset={reset}
            />
          </ErrorBoundary>
        </Panel>

        {/* ---- column 3: capacity and audit ---- */}
        <div className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-gap">
          <Panel
            title="Response capacity"
            bodyClassName="min-h-0 p-2"
            aside={<StatusChip status="live" />}
          >
            <ErrorBoundary label="Response capacity" compact>
              <ResponseCapacity
                reference={reference}
                channels={channels.data?.channels ?? null}
                apiOffline={apiOffline}
              />
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Dispatch log · audit trail"
            flush
            bodyClassName="min-h-0"
            aside={
              <span className="num">
                {int(dispatchLog.data?.dispatches.length ?? 0)} entries
              </span>
            }
          >
            <ErrorBoundary label="Dispatch log" compact>
              {dispatchLog.error ? (
                <Failed
                  label="API offline"
                  detail="The dispatch log lives in the database and needs the API. Start it with: python -m uvicorn api.main:app --port 8000"
                  onRetry={() => void dispatchLog.refetch()}
                />
              ) : dispatchLog.isLoading ? (
                <Loading label="Loading audit trail" />
              ) : (
                <DispatchLog entries={dispatchLog.data?.dispatches ?? []} />
              )}
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}
