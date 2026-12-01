import { useState } from 'react';
import { Check, ShieldQuestion, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { describeApiError } from '@/lib/queries';
import { useJudgeReport } from '@/lib/opsQueries';
import type { Report, ReportList } from '@/lib/ops';

/**
 * The verification queue.
 *
 * The asymmetry rule in operation: a volunteer turns a lead into evidence, or
 * discards it, and only the first of those can ever reach a trigger. Both
 * decisions are recorded — a rejection is data about how reliable the channel
 * is, and throwing it away would make the false-alarm rate unknowable.
 *
 * A judgement is terminal. The server refuses to re-judge a report, so the
 * queue cannot be quietly reversed after the fact.
 */

const KIND_LABELS: Record<string, string> = {
  sighting: 'Sighting',
  pugmark: 'Pugmark',
  livestock_kill: 'Livestock kill',
  pet_kill: 'Pet kill',
  scat: 'Scat',
};

interface Props {
  data: ReportList;
  selected: string | null;
  onSelect: (report: Report) => void;
}

export function VerificationQueue({ data, selected, onSelect }: Props) {
  const judge = useJudgeReport();
  const [volunteer, setVolunteer] = useState('');
  const [filter, setFilter] = useState<'unverified' | 'all'>('unverified');

  const canJudge = volunteer.trim().length >= 2;
  const rows =
    filter === 'unverified'
      ? data.reports.filter((r) => r.status === 'unverified')
      : data.reports;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {/* ---- the rule, stated above the queue it governs ---- */}
      <div className="flex shrink-0 items-start gap-2 border border-line-2 bg-panel-2/60 px-2 py-1.5">
        <ShieldQuestion
          size={12}
          className="mt-px shrink-0 text-amber"
          aria-hidden
        />
        <p className="min-w-0 flex-1 text-2xs leading-snug text-muted">
          {data.trigger_rule}
        </p>
      </div>

      {/* ---- who is judging ---- */}
      <div className="flex shrink-0 w-full min-w-0 items-center gap-1.5">
        <input
          value={volunteer}
          onChange={(e) => setVolunteer(e.target.value)}
          placeholder="Volunteer name — required to judge"
          aria-label="Volunteer name"
          data-testid="volunteer-name"
          className="min-w-0 flex-1 border border-line bg-bg px-1.5 py-1 text-xs text-text outline-none placeholder:text-dim/70"
        />
        <div className="flex shrink-0 gap-px">
          {(['unverified', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={cn(
                'border px-1.5 py-1 text-2xs uppercase tracking-wider transition-colors',
                filter === f
                  ? 'border-forest/50 bg-forest/10 text-forest'
                  : 'border-line text-dim hover:border-line-2 hover:text-muted',
              )}
            >
              {f === 'unverified' ? `Queue ${data.counts.unverified}` : 'All'}
            </button>
          ))}
        </div>
      </div>

      {judge.isError ? (
        <p className="shrink-0 text-2xs leading-snug text-tier-red">
          {describeApiError(judge.error)}
        </p>
      ) : null}

      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
        {rows.length === 0 ? (
          <li className="flex h-full items-center justify-center text-2xs text-dim">
            {filter === 'unverified'
              ? 'Nothing waiting. Every report has been judged.'
              : 'No reports yet.'}
          </li>
        ) : null}

        {rows.map((report) => {
          const open = report.status === 'unverified';
          return (
            <li
              key={report.public_id}
              data-testid="queue-row"
              className={cn(
                'min-w-0 border px-2 py-1.5',
                selected === report.public_id
                  ? 'border-line-2 bg-panel-3'
                  : 'border-line bg-panel-2/40',
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(report)}
                className="flex w-full min-w-0 items-baseline gap-2 text-left"
              >
                <span className="num shrink-0 text-2xs text-dim">
                  {report.public_id.slice(4)}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-text">
                  {KIND_LABELS[report.kind] ?? report.kind}
                  {report.locality ? (
                    <span className="text-dim"> · {report.locality}</span>
                  ) : null}
                </span>
                <StatusPill status={report.status} />
              </button>

              <div className="mt-0.5 flex w-full min-w-0 items-baseline gap-2">
                <span className="num shrink-0 text-2xs text-dim">
                  {report.cell_id ?? 'outside grid'}
                </span>
                <span className="min-w-0 flex-1 truncate text-2xs text-dim">
                  {report.description ?? 'no description'}
                </span>
                {report.photo ? (
                  <span className="shrink-0 text-2xs text-forest">photo</span>
                ) : null}
              </div>

              {open ? (
                <div className="mt-1 flex w-full min-w-0 gap-1">
                  <button
                    type="button"
                    disabled={!canJudge || judge.isPending}
                    data-testid="verify-report"
                    onClick={() =>
                      judge.mutate({
                        publicId: report.public_id,
                        status: 'verified',
                        volunteer: volunteer.trim(),
                      })
                    }
                    className="flex flex-1 items-center justify-center gap-1 border border-forest/50 bg-forest/10 px-2 py-0.5 text-2xs uppercase tracking-wider text-forest hover:bg-forest/20 disabled:opacity-40"
                  >
                    <Check size={10} aria-hidden />
                    Verify
                  </button>
                  <button
                    type="button"
                    disabled={!canJudge || judge.isPending}
                    data-testid="reject-report"
                    onClick={() =>
                      judge.mutate({
                        publicId: report.public_id,
                        status: 'rejected',
                        volunteer: volunteer.trim(),
                        reason: 'Could not be confirmed.',
                      })
                    }
                    className="flex flex-1 items-center justify-center gap-1 border border-line px-2 py-0.5 text-2xs uppercase tracking-wider text-dim hover:border-tier-red/50 hover:text-tier-red disabled:opacity-40"
                  >
                    <X size={10} aria-hidden />
                    Reject
                  </button>
                </div>
              ) : (
                <div className="mt-0.5 text-2xs text-dim">
                  {report.status} by{' '}
                  <span className="text-muted">{report.verified_by}</span>
                  {report.reject_reason ? ` · ${report.reject_reason}` : ''}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {!canJudge && data.counts.unverified > 0 ? (
        <p className="shrink-0 text-2xs leading-snug text-dim">
          Enter a volunteer name to judge. Verification is attributable — an
          anonymous verification is not a verification.
        </p>
      ) : null}
    </div>
  );
}

function StatusPill({ status }: { status: Report['status'] }) {
  const style =
    status === 'verified'
      ? 'border-forest/50 bg-forest/10 text-forest'
      : status === 'rejected'
        ? 'border-line text-dim'
        : 'border-amber/50 bg-amber/10 text-amber';
  return <span className={cn('chip shrink-0', style)}>{status}</span>;
}
