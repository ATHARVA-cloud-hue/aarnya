import { useMemo, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { CellMap, type MapPin } from '@/components/CellMap';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Failed, Loading, Panel, Stat, StatusChip } from '@/components/ui';
import { int } from '@/lib/format';
import { describeApiError, describeDataError, useGrid } from '@/lib/queries';
import { useReports } from '@/lib/opsQueries';
import type { Report } from '@/lib/ops';
import { ReportIntake } from '@/panels/ReportIntake';
import { VerificationQueue } from '@/panels/VerificationQueue';

/**
 * /reports -- feed 3, citizen reports.
 *
 * Live as a mechanism, pending as a feed: the intake, the queue and the
 * database are real and work end to end, but there is no public reporting
 * programme behind them yet, so no report in this system is evidence of
 * anything in the field.
 *
 * The asymmetry rule governs the screen. A report arrives unverified, is
 * visible as a lead, and contributes nothing. Only a volunteer's verification
 * makes it count toward a trigger, and that judgement is attributable and
 * terminal.
 */

/** Public WhatsApp intake number is not yet provisioned; the text is. */
const WA_INTAKE_TEXT =
  'Aarnya leopard report. Location: (share your live location). What I saw: ';

export function Reports() {
  const grid = useGrid();
  const reports = useReports();

  const [pin, setPin] = useState<{ lat: number; lon: number } | null>(null);
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<Report | null>(null);

  const pins = useMemo<MapPin[]>(() => {
    const list: MapPin[] = (reports.data?.reports ?? []).map((r) => ({
      id: r.public_id,
      lat: r.lat,
      lon: r.lon,
      state: r.status,
    }));
    if (pin) {
      list.push({ id: 'draft', lat: pin.lat, lon: pin.lon, state: 'draft' });
    }
    return list;
  }, [reports.data, pin]);

  if (grid.isLoading) {
    return (
      <div className="p-gap">
        <Loading label="Loading the grid" />
      </div>
    );
  }
  if (grid.error || !grid.data) {
    return (
      <div className="p-gap">
        <Failed
          label="The grid could not be loaded."
          detail={describeDataError(grid.error)}
          onRetry={grid.refetch}
        />
      </div>
    );
  }

  const counts = reports.data?.counts;
  const offline = reports.isError;
  const waLink = `https://wa.me/?text=${encodeURIComponent(WA_INTAKE_TEXT)}`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- pending banner ---- */}
      <div
        className="flex shrink-0 items-center gap-3 border border-amber/45 bg-amber/5 px-3 py-2"
        data-testid="reports-pending"
      >
        <MessageSquare size={14} className="shrink-0 text-amber" aria-hidden />
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-amber">
          Citizen reports
        </h1>
        <StatusChip status="pending" />
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          The intake, the verification queue and the database are live and work
          end to end. The <span className="text-amber">feed</span> is pending:
          there is no public reporting programme running yet, so nothing here
          is evidence of a leopard in the field. Only volunteer-verified
          reports can ever count toward a trigger.
        </p>
        <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
          Trigger 3 of 3 · no data
        </span>
      </div>

      {/* ---- counts ---- */}
      <div className="grid shrink-0 grid-cols-4 gap-gap">
        <Figure
          label="In the queue"
          value={counts ? int(counts.unverified) : '—'}
          note="awaiting a volunteer's judgement"
          tone="amber"
        />
        <Figure
          label="Verified"
          value={counts ? int(counts.verified) : '—'}
          note="the only reports that may reach a trigger"
          tone="forest"
        />
        <Figure
          label="Rejected"
          value={counts ? int(counts.rejected) : '—'}
          note="kept, not deleted — a false-alarm rate needs them"
        />
        <Figure
          label="Total received"
          value={counts ? int(counts.total) : '—'}
          note="all channels: web form and WhatsApp"
        />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)_minmax(0,0.78fr)] gap-gap xl:grid-cols-[390px_minmax(0,1fr)_minmax(0,0.8fr)]">
        {/* column 1: intake */}
        <Panel
          title="Report a sighting"
          bodyClassName="min-h-0 p-2.5"
          aside={<span className="num">POST /api/reports</span>}
        >
          <ErrorBoundary label="Report intake" compact>
            <ReportIntake
              pin={pin}
              picking={picking}
              onRequestPin={() => setPicking((v) => !v)}
              onSubmitted={() => {
                setPin(null);
                setPicking(false);
              }}
            />
          </ErrorBoundary>
        </Panel>

        {/* column 2: the map */}
        <Panel
          title="Report locations"
          flush
          aside={
            <span className="flex items-center gap-2">
              <Swatch color="#905A19" label="unverified" />
              <Swatch color="#2B7449" label="verified" />
              <Swatch color="#8A9680" label="rejected" hollow />
            </span>
          }
        >
          <ErrorBoundary label="Report map" compact>
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1">
                <CellMap
                  cells={grid.data.collection}
                  incidents={grid.data.reference.incidents}
                  theme="tier"
                  pins={pins}
                  showSites={false}
                  selected={selected?.cell_id ?? null}
                  onMapClick={
                    picking
                      ? (lat, lon) => {
                          setPin({ lat, lon });
                          setPicking(false);
                        }
                      : undefined
                  }
                />
              </div>
              <div className="shrink-0 border-t border-line p-2">
                <p className="text-2xs leading-snug text-dim">
                  {picking
                    ? 'Click anywhere on the map to place the report pin.'
                    : 'Cells are shaded by tier. A report pin is coloured by its verification state, so a lead is never mistaken for evidence at a glance.'}
                </p>
              </div>
            </div>
          </ErrorBoundary>
        </Panel>

        {/* column 3: the queue and the WhatsApp channel */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="Verification queue"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
            aside={
              counts ? (
                <span className="num text-amber">{counts.unverified} open</span>
              ) : null
            }
          >
            <ErrorBoundary label="Verification queue" compact>
              {reports.isLoading ? (
                <Loading label="Loading reports" />
              ) : offline ? (
                <div className="flex h-full flex-col justify-center gap-1.5 text-center">
                  <p className="text-2xs leading-snug text-amber">
                    The Aarnya API is not running, so the queue cannot be read.
                  </p>
                  <p className="text-2xs leading-snug text-dim">
                    {describeApiError(reports.error)}
                  </p>
                </div>
              ) : reports.data ? (
                <VerificationQueue
                  data={reports.data}
                  selected={selected?.public_id ?? null}
                  onSelect={setSelected}
                />
              ) : null}
            </ErrorBoundary>
          </Panel>

          <Panel
            title="WhatsApp intake"
            bodyClassName="p-2.5"
            className="shrink-0"
            aside={<StatusChip status="pending" />}
          >
            <ErrorBoundary label="WhatsApp intake" compact>
              <p className="text-2xs leading-snug text-muted">
                Most people in these wards will report over WhatsApp or not at
                all. The deep link below opens a pre-filled message; the
                department number it should address is not yet provisioned, so
                it opens the contact picker instead.
              </p>
              <a
                href={waLink}
                target="_blank"
                rel="noreferrer"
                data-testid="wa-intake"
                className="mt-1.5 flex items-center justify-center gap-1.5 border border-line px-2 py-1 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text"
              >
                Open the WhatsApp intake draft
              </a>
              <p className="mt-1.5 text-2xs leading-snug text-dim">
                A WhatsApp report enters the same queue as a web report and is
                equally unverified until a volunteer judges it. The channel
                changes who can report, not what counts as evidence.
              </p>
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Swatch({
  color,
  label,
  hollow,
}: {
  color: string;
  label: string;
  hollow?: boolean;
}) {
  return (
    <span className="flex items-center gap-1 text-2xs text-dim">
      <span
        className="inline-block h-2 w-2 rounded-full border"
        style={{
          backgroundColor: hollow ? 'transparent' : color,
          borderColor: color,
        }}
        aria-hidden
      />
      {label}
    </span>
  );
}

function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone?: 'forest' | 'amber';
}) {
  return (
    <div className="panel min-w-0 overflow-hidden px-3 py-2">
      <Stat label={label} value={value} note={note} tone={tone ?? 'default'} />
    </div>
  );
}
