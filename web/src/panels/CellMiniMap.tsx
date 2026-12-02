import { useEffect, useMemo, useRef, useState } from 'react';
import type { CellCollection, CellProps } from '@/lib/schema';
import { TIER_COLOR } from '@/lib/tiers';

/**
 * A small locator map for one cell: the cell outlined against its immediate
 * neighbours, drawn as inline SVG rather than a second MapLibre instance.
 *
 * Two reasons for SVG here. A drawer that opens and closes repeatedly would
 * create and tear down a WebGL context each time, which is both slow and a
 * reliable way to exhaust the browser's context limit. And at this size the
 * job is purely "where is this cell, and what surrounds it" -- no panning, no
 * zooming, no basemap. Plain geometry answers that with no failure modes.
 */

interface Props {
  cell: CellProps;
  collection: CellCollection;
  /** Half-width of the window around the cell, in degrees. */
  span?: number;
}

export function CellMiniMap({ cell, collection, span = 0.035 }: Props) {
  const wrapper = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = wrapper.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) setSize({ width: box.width, height: box.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const view = useMemo(() => {
    const lonSpan = span;
    // Keep the aspect honest at this latitude: a degree of longitude is
    // shorter than a degree of latitude.
    const latSpan = span * Math.cos((cell.lat * Math.PI) / 180);
    return {
      minLon: cell.lon - lonSpan,
      maxLon: cell.lon + lonSpan,
      minLat: cell.lat - latSpan,
      maxLat: cell.lat + latSpan,
    };
  }, [cell.lon, cell.lat, span]);

  const neighbours = useMemo(() => {
    return collection.features.filter((f) => {
      const p = f.properties;
      return (
        p.lon >= view.minLon &&
        p.lon <= view.maxLon &&
        p.lat >= view.minLat &&
        p.lat <= view.maxLat
      );
    });
  }, [collection.features, view]);

  if (size.width === 0 || size.height === 0) {
    return <div ref={wrapper} className="h-full w-full bg-bg" />;
  }

  const project = (lon: number, lat: number): [number, number] => [
    ((lon - view.minLon) / (view.maxLon - view.minLon)) * size.width,
    // SVG y grows downward; latitude grows upward.
    size.height - ((lat - view.minLat) / (view.maxLat - view.minLat)) * size.height,
  ];

  const pathFor = (rings: [number, number][][]): string =>
    rings
      .map(
        (ring) =>
          ring
            .map((point, i) => {
              const [x, y] = project(point[0], point[1]);
              return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ') + ' Z',
      )
      .join(' ');

  return (
    <div ref={wrapper} className="relative h-full w-full overflow-hidden bg-bg">
      <svg
        width={size.width}
        height={size.height}
        role="img"
        aria-label={`Location of cell ${cell.cell_id} and its neighbours`}
      >
        {neighbours.map((feature) => {
          const isSubject = feature.properties.cell_id === cell.cell_id;
          return (
            <path
              key={feature.properties.cell_id}
              d={pathFor(feature.geometry.coordinates)}
              fill={TIER_COLOR[feature.properties.tier]}
              fillOpacity={isSubject ? 0.9 : 0.3}
              stroke={isSubject ? '#273528' : '#EDE6D6'}
              strokeWidth={isSubject ? 1.6 : 0.4}
            />
          );
        })}
      </svg>
      <div className="num pointer-events-none absolute bottom-1 left-1.5 text-2xs text-dim">
        {neighbours.length} cells within {(span * 111).toFixed(1)} km
      </div>
    </div>
  );
}
