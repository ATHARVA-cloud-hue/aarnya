import { useMemo } from 'react';
import {
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import type { CellProps } from '@/lib/schema';
import { interfaceScatter } from '@/lib/data';
import { TIER_COLOR, TIER_LABEL, TIER_ORDER_DESC } from '@/lib/tiers';
import { dec, int, pct } from '@/lib/format';

/**
 * "The interface, plotted" -- built-up share on x, forest share on y, one
 * point per cell, coloured by exposure tier.
 *
 * This is the clearest statement of the whole thesis: conflict is not where
 * the forest is, and not where the city is. It is on the diagonal band where
 * the two meet, because `interface = 4 x forest x builtup` peaks at a 50/50
 * mix. The annotated band and the anti-diagonal make that visible rather than
 * asserted -- the cells really do fall along forest + builtup ~ 1, and the red
 * ones really do sit in the middle of it.
 */

interface Props {
  cells: CellProps[];
}

export function InterfaceScatter({ cells }: Props) {
  const points = useMemo(() => interfaceScatter(cells), [cells]);

  // Draw green first and red last so priority cells are never hidden under
  // the 486 normal ones.
  const ordered = useMemo(() => {
    const rank: Record<string, number> = {
      green: 0,
      yellow: 1,
      orange: 2,
      red: 3,
    };
    return [...points].sort(
      (a, b) => (rank[a.tier] ?? 0) - (rank[b.tier] ?? 0),
    );
  }, [points]);

  if (ordered.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-dim">
        No cell has both a forest and a built-up share.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 12, bottom: 20, left: 2 }}>
            <CartesianGrid stroke="#D6C9AF" strokeOpacity={0.5} />

            {/*
              forest + builtup = 1. Almost every cell sits on or just under
              this line, because the two WorldCover classes dominate the
              landscape. The interface peak is at its midpoint.
            */}
            <ReferenceLine
              segment={[
                { x: 0, y: 1 },
                { x: 1, y: 0 },
              ]}
              stroke="#C2B088"
              strokeDasharray="3 3"
              strokeWidth={1}
              ifOverflow="extendDomain"
            />
            {/* The 50/50 mix: the theoretical maximum of the interface index. */}
            <ReferenceLine
              segment={[
                { x: 0.5, y: 0 },
                { x: 0.5, y: 1 },
              ]}
              stroke="#905A19"
              strokeOpacity={0.35}
              strokeWidth={1}
            />
            <ReferenceLine
              segment={[
                { x: 0, y: 0.5 },
                { x: 1, y: 0.5 },
              ]}
              stroke="#905A19"
              strokeOpacity={0.35}
              strokeWidth={1}
            />

            <XAxis
              type="number"
              dataKey="x"
              domain={[0, 1]}
              ticks={[0, 0.25, 0.5, 0.75, 1]}
              tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
              stroke="#C2B088"
              tick={{ fontSize: 10, fill: '#5A6A54', fontFamily: 'JetBrains Mono' }}
              tickLine={{ stroke: '#D6C9AF' }}
              axisLine={{ stroke: '#D6C9AF' }}
              label={{
                value: 'BUILT-UP SHARE',
                position: 'insideBottom',
                offset: -12,
                style: {
                  fontSize: 9,
                  fill: '#5A6A54',
                  letterSpacing: '0.1em',
                },
              }}
            />
            <YAxis
              type="number"
              dataKey="y"
              domain={[0, 1]}
              ticks={[0, 0.25, 0.5, 0.75, 1]}
              tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
              stroke="#C2B088"
              tick={{ fontSize: 10, fill: '#5A6A54', fontFamily: 'JetBrains Mono' }}
              tickLine={{ stroke: '#D6C9AF' }}
              axisLine={{ stroke: '#D6C9AF' }}
              width={34}
              label={{
                value: 'FOREST SHARE',
                angle: -90,
                position: 'insideLeft',
                offset: 14,
                style: {
                  fontSize: 9,
                  fill: '#5A6A54',
                  letterSpacing: '0.1em',
                  textAnchor: 'middle',
                },
              }}
            />
            <Tooltip
              content={<ScatterTooltip />}
              isAnimationActive={false}
              cursor={{ stroke: '#C2B088', strokeDasharray: '2 2' }}
            />
            <Scatter data={ordered} isAnimationActive={false}>
              {ordered.map((p) => (
                <Cell
                  key={p.cell_id}
                  fill={TIER_COLOR[p.tier]}
                  fillOpacity={p.tier === 'green' ? 0.45 : 0.9}
                  r={p.tier === 'green' ? 1.9 : 3}
                  stroke={p.tier === 'red' ? '#F7F2E8' : 'none'}
                  strokeWidth={p.tier === 'red' ? 0.6 : 0}
                />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-1.5 shrink-0 space-y-1.5 border-t border-line pt-1.5">
        <p className="text-xs leading-snug text-muted">
          Cells sit along{' '}
          <span className="num text-text">forest + built-up ≈ 1</span>. The
          interface index{' '}
          <span className="num text-text">4 × forest × built-up</span> peaks at
          the midpoint of that band — the squeezed park edge. Pure forest and
          pure city both score zero, and both are where conflict does not
          happen.
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {TIER_ORDER_DESC.map((tier) => (
            <span key={tier} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2"
                style={{ backgroundColor: TIER_COLOR[tier] }}
                aria-hidden
              />
              <span className="text-2xs uppercase tracking-wider text-muted">
                {TIER_LABEL[tier]}
              </span>
            </span>
          ))}
          <span className="ml-auto flex items-center gap-1.5">
            <span className="inline-block h-px w-4 bg-amber/50" aria-hidden />
            <span className="text-2xs text-dim">50% mix</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-px w-4 border-t border-dashed border-line-2"
              aria-hidden
            />
            <span className="text-2xs text-dim">forest + built-up = 1</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function ScatterTooltip({ active, payload }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload as
    | {
        cell_id: string;
        x: number;
        y: number;
        tier: keyof typeof TIER_COLOR;
        exposure: number | null;
        interface: number | null;
        people: number | null;
      }
    | undefined;
  if (!point) return null;

  return (
    <div className="border border-line-2 bg-bg/96 p-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="num text-xs font-semibold text-text">
          {point.cell_id}
        </span>
        <span
          className="text-2xs uppercase tracking-wider"
          style={{ color: TIER_COLOR[point.tier] }}
        >
          {TIER_LABEL[point.tier]}
        </span>
      </div>
      <dl className="mt-1 space-y-0.5">
        <Row label="Forest" value={pct(point.y)} />
        <Row label="Built-up" value={pct(point.x)} />
        <Row label="Interface" value={dec(point.interface, 3)} />
        <Row label="Exposure" value={dec(point.exposure, 1)} />
        <Row label="People / km²" value={int(point.people)} />
      </dl>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-2xs text-dim">{label}</dt>
      <dd className="num text-2xs text-muted">{value}</dd>
    </div>
  );
}
