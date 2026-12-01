import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { dec, int } from '@/lib/format';
import type { HistogramBin, Meta } from '@/lib/schema';

/**
 * Distribution of measured NDVI change across the grid.
 *
 * The important thing this chart communicates is that most of the grid did
 * NOT lose vegetation. The distribution is centred just below zero with a long
 * right tail, and only the cells in that tail cross the trigger. A chart that
 * showed only the tail would misrepresent the landscape.
 *
 * Bars left of zero are gain, not loss, and are coloured as such. The trigger
 * threshold is drawn as a line so the 51 firing cells can be read off the
 * chart directly.
 */

const GAIN = '#2E7A4A';
const NEUTRAL = '#4A4A2A';
const LOSS = '#C07A33';
const TRIGGER = '#D6473C';

interface Props {
  bins: HistogramBin[];
  meta: Meta;
  /**
   * Cells whose habitat trigger actually fired, counted from the cells
   * themselves. It is NOT derived from the bins: the bin straddling the
   * threshold contains cells on both sides of it, so summing bins undercounts
   * (47 against the true 51) and would put two different numbers for the same
   * thing on one screen.
   */
  firing: number;
}

export function LossHistogram({ bins, meta, firing }: Props) {
  const threshold = meta.thresholds.habitat_ndvi_loss ?? 0.05;
  // `stats` is a Record lookup, so it is optional at the type level
  // even though the pipeline always writes it.
  const stats = meta.stats.ndvi_loss;
  if (!stats) return null;

  const data = bins.map((b) => {
    // `mid` is optional in the schema, so derive it from the bounds rather
    // than assuming the writer supplied it.
    const mid = b.mid ?? (b.from + b.to) / 2;
    return {
      ...b,
      mid,
      label: dec(mid, 3),
      color:
        mid >= threshold
          ? TRIGGER
          : mid > 0.02
            ? LOSS
            : mid >= -0.005
              ? NEUTRAL
              : GAIN,
    };
  });

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-2xs">
        <Key color={GAIN} label="NDVI gain" />
        <Key color={NEUTRAL} label="no change" />
        <Key color={LOSS} label="loss, below trigger" />
        <Key color={TRIGGER} label={`loss ≥ ${dec(threshold, 2)} — fires`} />
      </div>

      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 4, right: 6, bottom: 2, left: -18 }}
            barCategoryGap={1}
          >
            <XAxis
              dataKey="label"
              tick={{ fontSize: 8, fill: '#6E8578' }}
              tickLine={false}
              axisLine={{ stroke: '#243A2D' }}
              interval={3}
            />
            <YAxis
              tick={{ fontSize: 8, fill: '#6E8578' }}
              tickLine={false}
              axisLine={false}
              width={34}
            />
            <ReferenceLine
              x={data.find((d) => d.mid >= 0)?.label}
              stroke="#3E5A48"
              strokeDasharray="2 2"
            />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.04)' }}
              contentStyle={{
                background: '#101A14',
                border: '1px solid #2A4133',
                borderRadius: 0,
                fontSize: 11,
                padding: '4px 7px',
              }}
              labelStyle={{ color: '#9FB3A6', fontSize: 10 }}
              itemStyle={{ color: '#D6E3DA' }}
              formatter={(value: number, _n, item) => {
                const bin = item.payload as HistogramBin;
                return [
                  `${int(value)} cells`,
                  `${dec(bin.from, 3)} to ${dec(bin.to, 3)}`,
                ];
              }}
              labelFormatter={() => ''}
            />
            <Bar dataKey="count" isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.label} fill={d.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid shrink-0 grid-cols-4 gap-2 border-t border-line pt-1.5">
        <Figure label="Mean" value={dec(stats.mean, 4)} note="across 681 cells" />
        <Figure label="Median" value={dec(stats.p50 ?? 0, 4)} note="below zero" />
        <Figure label="Max loss" value={dec(stats.max, 4)} note="single cell" />
        <Figure
          label="Fire the trigger"
          value={int(firing)}
          note={`≥ ${dec(threshold, 2)} NDVI drop`}
          tone
        />
      </div>

      <p className="shrink-0 text-2xs leading-snug text-dim">
        The grid as a whole is close to stable: the median cell is at{' '}
        <span className="num text-muted">{dec(stats.p50 ?? 0, 4)}</span>, which
        is a very slight <span className="text-forest">gain</span>. Habitat loss
        here is a tail, not a trend — which is exactly why it needs a per-cell
        trigger rather than a landscape average.
      </p>
    </div>
  );
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1 text-dim">
      <span
        className="inline-block h-2 w-2 shrink-0"
        style={{ backgroundColor: color }}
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
  tone?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="truncate text-2xs uppercase tracking-wider text-dim">
        {label}
      </div>
      <div
        className={`num text-sm font-semibold leading-tight ${tone ? 'text-tier-red' : 'text-text'}`}
      >
        {value}
      </div>
      <div className="truncate text-2xs text-dim" title={note}>
        {note}
      </div>
    </div>
  );
}
