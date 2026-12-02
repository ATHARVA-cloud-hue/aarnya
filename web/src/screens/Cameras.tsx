import { useRef, useState } from 'react';
import { CircleOff, ShieldCheck, Upload } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Loading, Panel, StatusChip } from '@/components/ui';
import { int } from '@/lib/format';
import { describeApiError, useGrid } from '@/lib/queries';
import { useCameraStatus, useUploadFrame } from '@/lib/opsQueries';
import { DetectionFunnel } from '@/panels/DetectionFunnel';
import { EdgeStation } from '@/panels/EdgeStation';
import { ProposedStations } from '@/panels/ProposedStations';

/**
 * /cameras -- feed 2, the camera-trap network.
 *
 * Nothing on this screen is live, and the screen's whole job is to make that
 * impossible to miss while still showing that the engineering is real and
 * specified. Two separate "not live" facts are stated, because they have
 * different causes and different fixes:
 *
 *   1. THE FEED is pending. No station is deployed; camera-trap presence data
 *      needs a data-sharing agreement with the Forest Department and
 *      WCS-India and is published nowhere.
 *
 *   2. THE DETECTOR is not running here. MegaDetector needs PyTorch, which
 *      Windows Application Control blocks on this machine.
 *
 * The upload endpoint is real and can be exercised: it stores the frame and
 * returns an honest `not_run` result with an empty detection list. It never
 * renders a fabricated detection.
 */

export function Cameras() {
  const grid = useGrid();
  const status = useCameraStatus();
  const upload = useUploadFrame();
  const inputRef = useRef<HTMLInputElement>(null);
  const [station, setStation] = useState('CT-07');

  const detector = status.data?.detector;
  const offline = status.isError;

  return (
    <div className="flex h-full min-h-0 flex-col gap-gap p-gap">
      {/* ---- the pending banner, first thing read ---- */}
      <div
        className="flex shrink-0 items-center gap-3 border border-amber/45 bg-amber/5 px-3 py-2"
        data-testid="cameras-pending"
      >
        <CircleOff size={14} className="shrink-0 text-amber" aria-hidden />
        <h1 className="shrink-0 text-2xs font-semibold uppercase tracking-[0.11em] text-amber">
          Camera network
        </h1>
        <StatusChip status="pending" />
        <p className="min-w-0 flex-1 text-xs leading-snug text-text">
          This feed is not live. Camera-trap presence requires a data-sharing
          agreement with the Maharashtra Forest Department and WCS-India, and
          the data is not published anywhere. No station is deployed, no frame
          has been classified, and no detection is shown on this screen.
        </p>
        <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
          Trigger 2 of 3 · no data
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)_380px] gap-gap xl:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)_420px]">
        {/* column 1: the funnel, then where the stations would go */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="Detection funnel"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-[1.3]"
            aside={<StatusChip status="pending" />}
          >
            <ErrorBoundary label="Detection funnel" compact>
              <DetectionFunnel />
            </ErrorBoundary>
          </Panel>

          <Panel
            title="Proposed station siting"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
            aside={
              <>
                <span className="num">12 sites</span>
                <StatusChip status="live" />
              </>
            }
          >
            <ErrorBoundary label="Proposed stations" compact>
              {grid.data ? (
                <ProposedStations cells={grid.data.cells} />
              ) : (
                <Loading label="Loading the register" />
              )}
            </ErrorBoundary>
          </Panel>
        </div>

        {/* column 2: the hardware */}
        <Panel
          title="Edge station · one pole"
          bodyClassName="min-h-0 p-2"
          aside={<span className="num">6 components</span>}
        >
          <ErrorBoundary label="Edge station" compact>
            <EdgeStation />
          </ErrorBoundary>
        </Panel>

        {/* column 3: MegaDetector, and the live-but-honest upload path */}
        <div className="flex min-h-0 min-w-0 flex-col gap-gap">
          <Panel
            title="MegaDetector v5"
            bodyClassName="min-h-0 p-2.5"
            className="min-h-0 flex-1"
            aside={
              detector ? (
                <span
                  className={cn(
                    'num',
                    detector.inference_available ? 'text-forest' : 'text-amber',
                  )}
                >
                  {detector.inference_available ? 'running' : 'not running'}
                </span>
              ) : null
            }
          >
            <ErrorBoundary label="Detector" compact>
              {status.isLoading ? (
                <Loading label="Checking the detector" />
              ) : offline ? (
                <OfflineNote error={status.error} />
              ) : detector ? (
                <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-0.5">
                  <p className="text-2xs leading-relaxed text-muted">
                    <span className="text-text">{detector.model}</span> from the{' '}
                    {detector.vendor}, {detector.licence}-licensed and free. It
                    sorts a frame into{' '}
                    {detector.categories.map((c, i) => (
                      <span key={c}>
                        {i > 0 ? ', ' : ''}
                        <span className="text-text">{c}</span>
                      </span>
                    ))}{' '}
                    and discards everything that is not an animal.
                  </p>

                  <div className="flex w-full min-w-0 gap-2 border border-forest/35 bg-forest/5 px-2 py-1.5">
                    <ShieldCheck
                      size={13}
                      className="mt-0.5 shrink-0 text-forest"
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-2xs font-semibold uppercase tracking-wider text-forest">
                        No footage of people leaves the pole
                      </div>
                      <p className="mt-0.5 text-2xs leading-snug text-muted">
                        Inference runs on the device. A frame classified as
                        person or vehicle is counted and deleted on the spot —
                        only an animal crop is ever transmitted. That is what
                        makes a camera on a public forest path acceptable to
                        put up at all.
                      </p>
                    </div>
                  </div>

                  {/* The second, separate reason nothing is running. */}
                  <div className="border border-amber/40 bg-amber/5 px-2 py-1.5">
                    <div className="text-2xs font-semibold uppercase tracking-wider text-amber">
                      Detection is not running on this machine
                    </div>
                    <p className="mt-0.5 text-2xs leading-snug text-muted">
                      {detector.reason}
                    </p>
                    <div className="mt-1 text-2xs leading-snug text-dim">
                      Needs: {detector.requirements.join(' · ')}
                    </div>
                    <div className="mt-1 text-2xs leading-snug text-dim">
                      The real path is implemented and sits behind{' '}
                      <span className="num text-muted">
                        {detector.feature_flag}
                      </span>
                      . On a machine without the policy, set the flag and
                      MegaDetector runs with no other change. Active detector
                      right now:{' '}
                      <span className="num text-amber">
                        {detector.active_detector}
                      </span>
                      .
                    </div>
                  </div>

                  <div className="border border-line-2 bg-panel-2/60 px-2 py-1.5">
                    <div className="text-2xs font-semibold uppercase tracking-wider text-muted">
                      What turns this feed on
                    </div>
                    <ol className="mt-1 space-y-1">
                      <li className="flex w-full min-w-0 gap-1.5">
                        <span className="num shrink-0 text-2xs text-dim">1</span>
                        <span className="min-w-0 flex-1 text-2xs leading-snug text-muted">
                          A data-sharing agreement with the Forest Department
                          and WCS-India, or twelve stations installed by the
                          division itself. This is an institutional step, not a
                          technical one.
                        </span>
                      </li>
                      <li className="flex w-full min-w-0 gap-1.5">
                        <span className="num shrink-0 text-2xs text-dim">2</span>
                        <span className="min-w-0 flex-1 text-2xs leading-snug text-muted">
                          A machine whose policy permits the Torch wheels. The
                          inference code is written and tested against its
                          interface; only the import is blocked here.
                        </span>
                      </li>
                      <li className="flex w-full min-w-0 gap-1.5">
                        <span className="num shrink-0 text-2xs text-dim">3</span>
                        <span className="min-w-0 flex-1 text-2xs leading-snug text-muted">
                          One LoRaWAN gateway per cluster, within radio range
                          of the poles it serves.
                        </span>
                      </li>
                    </ol>
                    <p className="mt-1 text-2xs leading-snug text-dim">
                      Until all three hold, presence stays the second of three
                      escalation triggers with no data — which is why Aarnya
                      holds escalation and ranks by exposure instead.
                    </p>
                  </div>
                </div>
              ) : null}
            </ErrorBoundary>
          </Panel>

          {/* The endpoint is real; its answer is honest. */}
          <Panel
            title="Upload a frame · inference endpoint"
            bodyClassName="p-2.5"
            className="shrink-0"
            aside={<span className="num">POST /api/cameras/frames</span>}
          >
            <ErrorBoundary label="Frame upload" compact>
              <div className="flex w-full min-w-0 items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-1.5 border border-line bg-bg px-1.5 py-1">
                  <span className="shrink-0 text-2xs uppercase tracking-wider text-dim">
                    Station
                  </span>
                  <input
                    value={station}
                    onChange={(e) => setStation(e.target.value)}
                    aria-label="Station id"
                    className="min-w-0 flex-1 bg-transparent text-xs text-text outline-none"
                  />
                </label>
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  data-testid="frame-input"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) upload.mutate({ file, station });
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={upload.isPending}
                  data-testid="upload-frame"
                  className="flex shrink-0 items-center gap-1.5 border border-line px-2 py-1 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text disabled:opacity-50"
                >
                  <Upload size={11} aria-hidden />
                  {upload.isPending ? 'Uploading…' : 'Select frame'}
                </button>
              </div>

              {upload.isError ? (
                <p className="mt-1.5 text-2xs leading-snug text-tier-red">
                  {describeApiError(upload.error)}
                </p>
              ) : null}

              {upload.data ? (
                <div
                  className="mt-1.5 border border-line-2 bg-panel-2 px-2 py-1.5"
                  data-testid="frame-result"
                >
                  <div className="flex w-full min-w-0 items-baseline gap-2">
                    <span className="shrink-0 text-2xs uppercase tracking-wider text-dim">
                      Result
                    </span>
                    <span className="num shrink-0 text-xs font-semibold text-amber">
                      {upload.data.result.status}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-right text-2xs text-dim">
                      {int(upload.data.bytes)} bytes stored outside the repo ·
                      frame {upload.data.result.frame_id}
                    </span>
                  </div>
                  <p className="mt-1 text-2xs leading-snug text-text">
                    <span className="font-semibold">
                      {upload.data.result.detection_count} detections.
                    </span>{' '}
                    {upload.data.result.inference_ran
                      ? 'A model ran and returned this result.'
                      : 'No model looked at this frame — this is not the same as an empty frame, and nothing has been invented to fill the gap.'}
                  </p>
                  {upload.data.result.reason ? (
                    <p className="mt-1 text-2xs leading-snug text-dim">
                      {upload.data.result.reason}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-1.5 text-2xs leading-snug text-dim">
                  The upload and the inference interface are real and can be
                  exercised end to end. With the detector blocked, the response
                  carries{' '}
                  <span className="num text-muted">inference_ran: false</span>,
                  an empty detection list and the reason — never a fabricated
                  box.
                </p>
              )}
            </ErrorBoundary>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function OfflineNote({ error }: { error: unknown }) {
  return (
    <div className="flex h-full flex-col justify-center gap-1.5 text-center">
      <p className="text-2xs leading-snug text-amber">
        The Aarnya API is not running, so the detector status cannot be read.
      </p>
      <p className="text-2xs leading-snug text-dim">{describeApiError(error)}</p>
      <p className="text-2xs leading-snug text-dim">
        This does not change the answer: no camera is deployed and the feed is
        pending either way.
      </p>
    </div>
  );
}
