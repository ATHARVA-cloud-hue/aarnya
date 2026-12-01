import { useRef, useState } from 'react';
import { Camera, Crosshair, Send } from 'lucide-react';
import { cn } from '@/lib/cn';
import { dec } from '@/lib/format';
import { REPORT_KINDS, type Report } from '@/lib/ops';
import { describeApiError } from '@/lib/queries';
import { useCreateReport } from '@/lib/opsQueries';

/**
 * Citizen report intake.
 *
 * Every submission is created `unverified` by the server; there is no field
 * on this form that could change that. The note under the button says so,
 * because a reporter who believes their sighting has instantly become an
 * official record is being misled.
 */

interface Props {
  /** Pin set by clicking the map. Null until the reporter places one. */
  pin: { lat: number; lon: number } | null;
  onRequestPin: () => void;
  picking: boolean;
  onSubmitted: (report: Report) => void;
}

export function ReportIntake({ pin, onRequestPin, picking, onSubmitted }: Props) {
  const create = useCreateReport();
  const fileRef = useRef<HTMLInputElement>(null);

  const [kind, setKind] = useState<string>('sighting');
  const [locality, setLocality] = useState('');
  const [description, setDescription] = useState('');
  const [reporter, setReporter] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitted, setSubmitted] = useState<Report | null>(null);

  const canSubmit = pin != null && !create.isPending;

  const submit = () => {
    if (!pin) return;
    create.mutate(
      {
        kind,
        lat: pin.lat,
        lon: pin.lon,
        locality: locality.trim() || undefined,
        description: description.trim() || undefined,
        reporter: reporter.trim() || undefined,
        photo,
      },
      {
        onSuccess: (report) => {
          setSubmitted(report);
          setDescription('');
          setPhoto(null);
          onSubmitted(report);
        },
      },
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-0.5">
      {/* ---- type ---- */}
      <div className="shrink-0">
        <Label>What was seen</Label>
        <div className="mt-1 grid grid-cols-3 gap-px">
          {REPORT_KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => setKind(k.value)}
              aria-pressed={kind === k.value}
              className={cn(
                'truncate border px-1.5 py-1 text-2xs uppercase tracking-wider transition-colors',
                kind === k.value
                  ? 'border-forest/50 bg-forest/10 text-forest'
                  : 'border-line text-dim hover:border-line-2 hover:text-muted',
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>

      {/* ---- location ---- */}
      <div className="shrink-0">
        <Label>Where</Label>
        <div className="mt-1 flex w-full min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onRequestPin}
            aria-pressed={picking}
            data-testid="pick-pin"
            className={cn(
              'flex shrink-0 items-center gap-1.5 border px-2 py-1 text-2xs uppercase tracking-wider transition-colors',
              picking
                ? 'border-amber/60 bg-amber/10 text-amber'
                : 'border-line text-muted hover:border-line-2 hover:text-text',
            )}
          >
            <Crosshair size={11} aria-hidden />
            {picking ? 'Click the map' : 'Drop a pin'}
          </button>
          <span
            className="num min-w-0 flex-1 truncate text-2xs text-dim"
            data-testid="pin-coords"
          >
            {pin
              ? `${dec(pin.lat, 5)}°N  ${dec(pin.lon, 5)}°E`
              : 'no location set'}
          </span>
        </div>
        <input
          value={locality}
          onChange={(e) => setLocality(e.target.value)}
          placeholder="Nearest locality (optional)"
          aria-label="Nearest locality"
          className="mt-1 w-full border border-line bg-bg px-1.5 py-1 text-xs text-text outline-none placeholder:text-dim/70"
        />
      </div>

      {/* ---- description ---- */}
      <div className="shrink-0">
        <Label>What happened</Label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder="Time of day, how many animals, what they were doing, any livestock lost."
          aria-label="Description"
          className="mt-1 w-full resize-none border border-line bg-bg px-1.5 py-1 text-xs leading-snug text-text outline-none placeholder:text-dim/70"
        />
      </div>

      {/* ---- photo + reporter ---- */}
      <div className="flex shrink-0 w-full min-w-0 items-center gap-1.5">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          data-testid="report-photo"
          onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex shrink-0 items-center gap-1.5 border border-line px-2 py-1 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text"
        >
          <Camera size={11} aria-hidden />
          {photo ? 'Change photo' : 'Add photo'}
        </button>
        <span className="min-w-0 flex-1 truncate text-2xs text-dim">
          {photo ? photo.name : 'optional · jpg, png or webp, up to 8 MB'}
        </span>
      </div>

      <input
        value={reporter}
        onChange={(e) => setReporter(e.target.value)}
        placeholder="Your name or phone (optional)"
        aria-label="Reporter"
        className="shrink-0 w-full border border-line bg-bg px-1.5 py-1 text-xs text-text outline-none placeholder:text-dim/70"
      />

      <button
        type="button"
        onClick={submit}
        disabled={!canSubmit}
        data-testid="submit-report"
        className="flex shrink-0 items-center justify-center gap-1.5 border border-forest/50 bg-forest/10 px-2 py-1.5 text-2xs uppercase tracking-wider text-forest transition-colors hover:bg-forest/20 disabled:opacity-40"
      >
        <Send size={11} aria-hidden />
        {create.isPending ? 'Submitting…' : 'Submit report'}
      </button>

      {!pin ? (
        <p className="shrink-0 text-2xs leading-snug text-dim">
          A location is required. Drop a pin on the map — a report without
          coordinates cannot be tied to a cell and is of no operational use.
        </p>
      ) : null}

      {create.isError ? (
        <p className="shrink-0 text-2xs leading-snug text-tier-red">
          {describeApiError(create.error)}
        </p>
      ) : null}

      {submitted ? (
        <div
          className="shrink-0 border border-amber/45 bg-amber/5 px-2 py-1.5"
          data-testid="report-receipt"
        >
          <div className="flex w-full min-w-0 items-baseline gap-2">
            <span className="num shrink-0 text-2xs font-semibold text-text">
              {submitted.public_id}
            </span>
            <span className="shrink-0 text-2xs uppercase tracking-wider text-amber">
              {submitted.status}
            </span>
            <span className="num min-w-0 flex-1 truncate text-right text-2xs text-dim">
              {submitted.cell_id ?? 'outside the grid extent'}
            </span>
          </div>
          <p className="mt-0.5 text-2xs leading-snug text-muted">
            Logged. It cannot contribute to an escalation trigger until a
            volunteer verifies it — an unverified report is a lead, not
            evidence.
          </p>
        </div>
      ) : (
        <p className="shrink-0 border-t border-line pt-1.5 text-2xs leading-snug text-dim">
          Every report arrives <span className="text-text">unverified</span>.
          There is no field on this form that can change that, and the server
          rejects any attempt to submit something pre-verified.
        </p>
      )}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-2xs font-semibold uppercase tracking-wider text-dim">
      {children}
    </span>
  );
}
