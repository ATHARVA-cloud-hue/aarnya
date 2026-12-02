import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, {
  type ExpressionSpecification,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type MapGeoJSONFeature,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { CellCollection, CellProps } from '@/lib/schema';
import type { Incident } from '@/lib/reference';
import { TIER_COLOR } from '@/lib/tiers';
import { coord, dec, int, pct, signed } from '@/lib/format';

/**
 * MapLibre GL map of the 685-cell register.
 *
 * Two robustness rules from section 11 of the build brief drive the design:
 *
 *  1. "Guard every map operation -- MapLibre throws if a layer is added twice
 *     or a source is missing. Check before add, clean up on unmount."
 *     Every add is preceded by an existence check, and the whole setup runs
 *     once behind an `initialised` ref.
 *
 *  2. "If the basemap fails, the data layers still draw on a dark canvas."
 *     The style starts as a plain beige background with no remote dependency,
 *     so the cells always render. A raster basemap is then attached as a
 *     progressive enhancement; if its tiles fail, the map keeps working and
 *     the UI says the basemap is offline.
 */

export const SOURCE_ID = 'netra-cells';
export const FILL_LAYER = 'netra-cells-fill';
export const LINE_LAYER = 'netra-cells-line';
export const HIGHLIGHT_LAYER = 'netra-cells-highlight';
export const SITES_SOURCE = 'netra-sites';
export const PINS_SOURCE = 'netra-pins';
export const PINS_LAYER = 'netra-pins-point';
export const SITES_LAYER = 'netra-sites-point';
export const SITES_LABEL_LAYER = 'netra-sites-label';

/** Thematic layers, per section 8.1. */
export type Theme =
  | 'tier'
  | 'interface'
  | 'ndvi_loss'
  | 'people'
  | 'forest'
  | 'fitted_loss'
  | 'loss_only'
  | 'resistance';

export interface ThemeDef {
  key: Theme;
  label: string;
  /** Short unit/scale note shown in the legend. */
  unit: string;
  stops: { value: number; color: string; label: string }[];
  /** Property the colour ramp reads. */
  property: keyof CellProps;
}

// Sequential ramps, light to dark. The direction is inverted from the dark
// theme for the same reason the surfaces are: on a cream canvas the darkest
// value must be the strongest reading, not the faintest.
const RAMP_GREEN = ['#E3EDD8', '#B5D1A8', '#80B183', '#4C8C5E', '#235E3C'];
const RAMP_LOSS = ['#CFE0C6', '#CFC68C', '#BF8F3C', '#A85C22', '#96271C'];
const RAMP_POP = ['#E3EAD9', '#BBCFAB', '#86AE7C', '#4E8C5B', '#8F6A18'];

export const THEMES: ThemeDef[] = [
  {
    key: 'tier',
    label: 'Tier',
    unit: 'exposure percentile bands',
    property: 'exposure',
    stops: [
      { value: 0, color: TIER_COLOR.green, label: 'Normal' },
      { value: 1, color: TIER_COLOR.yellow, label: 'Watch' },
      { value: 2, color: TIER_COLOR.orange, label: 'Elevated' },
      { value: 3, color: TIER_COLOR.red, label: 'Priority' },
    ],
  },
  {
    key: 'interface',
    label: 'Interface',
    unit: 'interface index · 4 × forest × built-up',
    property: 'interface',
    stops: [
      { value: 0, color: RAMP_GREEN[0]!, label: '0.0' },
      { value: 0.25, color: RAMP_GREEN[1]!, label: '0.25' },
      { value: 0.5, color: RAMP_GREEN[2]!, label: '0.50' },
      { value: 0.75, color: RAMP_GREEN[3]!, label: '0.75' },
      { value: 1, color: RAMP_GREEN[4]!, label: '1.0' },
    ],
  },
  {
    key: 'ndvi_loss',
    label: 'Habitat',
    unit: 'NDVI drop, 2022/23 → 2025/26 dry season',
    property: 'ndvi_loss',
    stops: [
      { value: -0.05, color: RAMP_LOSS[0]!, label: '−0.05' },
      { value: 0, color: RAMP_LOSS[1]!, label: '0' },
      { value: 0.05, color: RAMP_LOSS[2]!, label: '0.05' },
      { value: 0.09, color: RAMP_LOSS[3]!, label: '0.09' },
      { value: 0.13, color: RAMP_LOSS[4]!, label: '0.13' },
    ],
  },
  {
    key: 'people',
    label: 'People',
    unit: 'residents per km² · WorldPop 2020',
    property: 'people',
    stops: [
      { value: 0, color: RAMP_POP[0]!, label: '0' },
      { value: 5000, color: RAMP_POP[1]!, label: '5 k' },
      { value: 15000, color: RAMP_POP[2]!, label: '15 k' },
      { value: 30000, color: RAMP_POP[3]!, label: '30 k' },
      { value: 55000, color: RAMP_POP[4]!, label: '55 k' },
    ],
  },
  {
    // Movement resistance. The ramp runs the opposite way to the others:
    // GREEN is permeable and RED is a barrier, because on this layer low is
    // the good outcome.
    key: 'resistance',
    label: 'Resistance',
    unit: 'modelled movement resistance · not field-verified',
    property: 'resistance',
    stops: [
      { value: 5, color: '#A8CBA4', label: '5' },
      { value: 20, color: '#5E9A6E', label: '20' },
      { value: 40, color: '#A9892F', label: '40' },
      { value: 60, color: '#B06329', label: '60' },
      { value: 77, color: '#A32E22', label: '77' },
    ],
  },
  {
    // Loss only: cells that GAINED vegetation drop to a flat ground tone so
    // the eye goes to measured loss alone. Gain is not hidden -- it has its
    // own swatch in the legend and the histogram shows the full
    // distribution -- but on this layer it is not the subject.
    key: 'loss_only',
    label: 'Loss only',
    unit: 'measured NDVI loss only · gain and no-change greyed',
    property: 'ndvi_loss',
    stops: [
      { value: 0.005, color: '#CFCBA8', label: '0.005' },
      { value: 0.02, color: '#C9A85C', label: '0.02' },
      { value: 0.05, color: '#BF7A2E', label: '0.05' },
      { value: 0.09, color: '#A83A26', label: '0.09' },
      { value: 0.13, color: '#8C2018', label: '0.13' },
    ],
  },
  {
    // In-sample fit from the driver model, NOT a forecast. The label and the
    // unit both say so, because this is the one layer on the map that a viewer
    // could mistake for a prediction.
    key: 'fitted_loss',
    label: 'Model fit',
    unit: 'in-sample fitted NDVI loss · not a forecast',
    property: 'fitted_loss',
    stops: [
      { value: -0.02, color: RAMP_LOSS[0]!, label: '−0.02' },
      { value: 0, color: RAMP_LOSS[1]!, label: '0' },
      { value: 0.02, color: RAMP_LOSS[2]!, label: '0.02' },
      { value: 0.04, color: RAMP_LOSS[3]!, label: '0.04' },
      { value: 0.06, color: RAMP_LOSS[4]!, label: '0.06' },
    ],
  },
  {
    key: 'forest',
    label: 'Forest',
    unit: 'tree-cover share of cell · ESA WorldCover',
    property: 'forest',
    stops: [
      { value: 0, color: RAMP_GREEN[0]!, label: '0%' },
      { value: 0.25, color: RAMP_GREEN[1]!, label: '25%' },
      { value: 0.5, color: RAMP_GREEN[2]!, label: '50%' },
      { value: 0.75, color: RAMP_GREEN[3]!, label: '75%' },
      { value: 1, color: RAMP_GREEN[4]!, label: '100%' },
    ],
  },
];

/**
 * The themes offered in the operational layer switcher.
 *
 * `fitted_loss` is deliberately excluded. It is model output, not a
 * measurement, and it belongs on /forecast where the page can frame it --
 * not one click away from the tier map an officer acts on.
 */
export const OPERATIONAL_THEMES = THEMES.filter(
  (t) =>
    t.key !== 'fitted_loss' &&
    t.key !== 'loss_only' &&
    t.key !== 'resistance',
);

/** Colour for cells with no measurement -- visibly different from a low value. */
const NO_DATA_COLOR = '#BDB6A8';

/** Flat ground tone for cells deliberately suppressed on the loss-only layer. */
const SUPPRESSED_COLOR = '#DFD8C6';

function fillColor(theme: Theme): ExpressionSpecification {
  if (theme === 'tier') {
    return [
      'match',
      ['get', 'tier'],
      'red', TIER_COLOR.red,
      'orange', TIER_COLOR.orange,
      'yellow', TIER_COLOR.yellow,
      'green', TIER_COLOR.green,
      NO_DATA_COLOR,
    ];
  }
  const def = THEMES.find((t) => t.key === theme);
  if (!def) return ['literal', NO_DATA_COLOR] as unknown as ExpressionSpecification;
  const interpolate: unknown[] = [
    'interpolate',
    ['linear'],
    ['to-number', ['get', def.property]],
  ];
  for (const stop of def.stops) {
    interpolate.push(stop.value, stop.color);
  }
  // A cell with no value for this property draws in the no-data colour, never
  // at the bottom of the ramp -- which would read as "measured, and low".
  //
  // The loss-only layer adds one more branch BEFORE the ramp: a cell that was
  // measured and did not lose vegetation is suppressed to the ground tone. It
  // is still distinct from the no-data colour, so "measured, no loss" never
  // reads as "not measured".
  const base: unknown[] = ['case', ['==', ['get', def.property], null], NO_DATA_COLOR];
  if (theme === 'loss_only') {
    base.push(['<', ['to-number', ['get', def.property]], 0.005], SUPPRESSED_COLOR);
  }
  base.push(interpolate);
  return base as unknown as ExpressionSpecification;
}

/**
 * A style with no network dependency: the cells render on a flat dark canvas
 * even with no internet and no tile server.
 */
function baseStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {},
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#EDE6D6' } }],
  };
}

/**
 * Basemap: OpenFreeMap vector tiles (OpenMapTiles schema), which need no API
 * key and no account -- section 13 of the brief forbids a mapping service
 * that requires a paid key.
 *
 * The layers below are authored in the Aarnya palette rather than pulled from
 * an off-the-shelf style, so the basemap reads as context and never competes
 * with the tier colours. Every one of them is optional: if the tiles fail,
 * the cells still draw on the flat dark canvas.
 */
const BASEMAP_SOURCE = 'openfreemap';
const BASEMAP_TILEJSON = 'https://tiles.openfreemap.org/backup_planet';

/**
 * The margins around the grid are not decoration. They are the city pressing
 * on the park boundary, which is the central argument of the project, so the
 * urban fabric has to be legible at the zoom that fits the whole grid
 * (roughly z10-z11).
 *
 * That drives three choices:
 *  - built-up land comes from `landuse`, which carries residential and
 *    industrial polygons down to low zoom, rather than `building`, which
 *    only appears around z13 and would leave the margins empty;
 *  - the road network includes tertiary and minor roads, because it is road
 *    *density* that reads as a city at this scale, not a few arterials;
 *  - the palette stays desaturated grey-green. Saturated colour is reserved
 *    for tier status, so the city must read through density and value, never
 *    through hue.
 */
const BASEMAP_LAYERS: maplibregl.LayerSpecification[] = [
  {
    id: 'bm-landcover',
    type: 'fill',
    source: BASEMAP_SOURCE,
    'source-layer': 'landcover',
    paint: { 'fill-color': '#E2DCC4', 'fill-opacity': 0.75 },
  },
  {
    id: 'bm-park',
    type: 'fill',
    source: BASEMAP_SOURCE,
    'source-layer': 'park',
    paint: { 'fill-color': '#CBDCC4', 'fill-opacity': 0.8 },
  },
  {
    // Residential fabric: the single most important basemap layer here.
    id: 'bm-urban',
    type: 'fill',
    source: BASEMAP_SOURCE,
    'source-layer': 'landuse',
    filter: [
      'in',
      ['get', 'class'],
      ['literal', ['residential', 'suburb', 'neighbourhood', 'quarter']],
    ],
    paint: {
      'fill-color': '#DCD2BE',
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.75, 13, 0.95],
    },
  },
  {
    // Industrial, commercial and retail read slightly harder than housing.
    id: 'bm-urban-dense',
    type: 'fill',
    source: BASEMAP_SOURCE,
    'source-layer': 'landuse',
    filter: [
      'in',
      ['get', 'class'],
      ['literal', ['industrial', 'commercial', 'retail']],
    ],
    paint: { 'fill-color': '#D2C7B0', 'fill-opacity': 0.9 },
  },
  {
    id: 'bm-water',
    type: 'fill',
    source: BASEMAP_SOURCE,
    'source-layer': 'water',
    paint: { 'fill-color': '#C3D4DC' },
  },
  {
    id: 'bm-building',
    type: 'fill',
    source: BASEMAP_SOURCE,
    'source-layer': 'building',
    minzoom: 12,
    paint: { 'fill-color': '#CFC4AC', 'fill-opacity': 0.8 },
  },
  {
    // Minor roads carry the density signal; they fade in as you zoom.
    id: 'bm-road-minor',
    type: 'line',
    source: BASEMAP_SOURCE,
    'source-layer': 'transportation',
    minzoom: 10,
    filter: [
      'in',
      ['get', 'class'],
      ['literal', ['tertiary', 'minor', 'service', 'residential']],
    ],
    paint: {
      'line-color': '#CDBFA4',
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.25, 15, 1.1],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.55, 13, 0.9],
    },
  },
  {
    id: 'bm-road',
    type: 'line',
    source: BASEMAP_SOURCE,
    'source-layer': 'transportation',
    filter: [
      'in',
      ['get', 'class'],
      ['literal', ['motorway', 'trunk', 'primary', 'secondary']],
    ],
    paint: {
      'line-color': '#BBAA8A',
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 2.4],
    },
  },
  {
    // The rail lines that fragment SGNP from Tungareshwar are a documented
    // barrier, so they are drawn distinctly rather than lumped with roads.
    id: 'bm-rail',
    type: 'line',
    source: BASEMAP_SOURCE,
    'source-layer': 'transportation',
    filter: ['==', ['get', 'class'], 'rail'],
    paint: {
      'line-color': '#A89572',
      'line-width': 0.7,
      'line-dasharray': [3, 2],
    },
  },
  {
    id: 'bm-boundary',
    type: 'line',
    source: BASEMAP_SOURCE,
    'source-layer': 'boundary',
    filter: ['<=', ['get', 'admin_level'], 6],
    paint: {
      'line-color': '#C2B088',
      'line-width': 0.7,
      'line-opacity': 0.7,
    },
  },
];

export interface HoverInfo {
  props: CellProps;
  x: number;
  y: number;
}

interface Props {
  cells: CellCollection;
  incidents: Incident[];
  theme: Theme;
  /** Cell ids to outline, e.g. the current top-exposure selection. */
  highlight?: string[];
  selected?: string | null;
  onSelect?: (props: CellProps | null) => void;
  showSites?: boolean;
  showBasemap?: boolean;
  /**
   * Point markers drawn over the grid, coloured by state. Used by /reports
   * for the citizen-report pins; omitted everywhere else.
   */
  pins?: MapPin[];
  /**
   * When set, a click anywhere on the map reports its coordinates instead of
   * selecting a cell. Used by the report intake's pin picker.
   */
  onMapClick?: (lat: number, lon: number) => void;
}

export interface MapPin {
  id: string;
  lat: number;
  lon: number;
  state: 'unverified' | 'verified' | 'rejected' | 'draft';
}

export function CellMap({
  cells,
  incidents,
  theme,
  highlight,
  selected,
  onSelect,
  showSites = true,
  showBasemap = true,
  pins,
  onMapClick,
}: Props) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const initialised = useRef(false);
  const [ready, setReady] = useState(false);
  const [basemapFailed, setBasemapFailed] = useState(false);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  const bounds = useMemo<LngLatBoundsLike>(() => {
    const bbox = cells.bbox;
    if (bbox && bbox.length === 4) {
      return [
        [bbox[0]!, bbox[1]!],
        [bbox[2]!, bbox[3]!],
      ];
    }
    return [
      [72.81, 19.1],
      [73.03, 19.54],
    ];
  }, [cells.bbox]);

  // ---- create the map once ----
  useEffect(() => {
    if (initialised.current || !container.current) return;
    initialised.current = true;

    let instance: maplibregl.Map;
    try {
      instance = new maplibregl.Map({
        container: container.current,
        style: baseStyle(),
        bounds,
        fitBoundsOptions: { padding: 18 },
        attributionControl: false,
        // The study area is tall and narrow; rotation would only confuse an
        // operator reading a grid reference.
        dragRotate: false,
        pitchWithRotate: false,
        touchZoomRotate: false,
        maxZoom: 15,
        minZoom: 8,
      });
    } catch (cause) {
      setFatal(
        cause instanceof Error
          ? cause.message
          : 'MapLibre could not initialise (WebGL may be unavailable).',
      );
      return;
    }
    map.current = instance;

    instance.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      'top-right',
    );
    instance.addControl(
      new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }),
      'bottom-left',
    );
    instance.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution:
          'Cells: Aarnya register spine · NDVI: Sentinel-2 · Population: WorldPop',
      }),
      'bottom-right',
    );

    instance.on('error', (event) => {
      // Tile and glyph failures are expected offline and must not be fatal.
      const message = event?.error?.message ?? '';
      if (/tile|glyph|sprite|fetch|network|load/i.test(message)) {
        setBasemapFailed(true);
        return;
      }
      console.warn('[Aarnya] map error', event?.error);
    });

    instance.on('load', () => {
      setReady(true);
    });

    return () => {
      // Clean up on unmount, per section 11.
      try {
        instance.remove();
      } catch {
        /* already torn down */
      }
      map.current = null;
      initialised.current = false;
    };
    // `bounds` is intentionally excluded: recreating the map on a bounds
    // change would discard the operator's pan and zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- add sources and layers once the style is loaded ----
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;

    try {
      if (!instance.getSource(SOURCE_ID)) {
        instance.addSource(SOURCE_ID, {
          type: 'geojson',
          data: cells as unknown as GeoJSON.FeatureCollection,
          promoteId: 'cell_id',
        });
      }

      if (!instance.getLayer(FILL_LAYER)) {
        instance.addLayer({
          id: FILL_LAYER,
          type: 'fill',
          source: SOURCE_ID,
          paint: {
            'fill-color': fillColor(theme),
            'fill-opacity': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              0.95,
              0.76,
            ],
          },
        });
      }

      if (!instance.getLayer(LINE_LAYER)) {
        instance.addLayer({
          id: LINE_LAYER,
          type: 'line',
          source: SOURCE_ID,
          paint: {
            'line-color': '#D6C9AF',
            'line-width': 0.4,
            'line-opacity': 0.55,
          },
        });
      }

      if (!instance.getLayer(HIGHLIGHT_LAYER)) {
        instance.addLayer({
          id: HIGHLIGHT_LAYER,
          type: 'line',
          source: SOURCE_ID,
          paint: {
            'line-color': '#273528',
            'line-width': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              2,
              ['boolean', ['feature-state', 'ranked'], false],
              1.2,
              0,
            ],
            'line-opacity': 0.9,
          },
        });
      }
    } catch (cause) {
      console.error('[Aarnya] failed to add cell layers', cause);
      setFatal('The cell layers could not be added to the map.');
    }
  }, [ready, cells, theme]);

  // ---- basemap as a progressive enhancement ----
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    try {
      if (showBasemap) {
        if (!instance.getSource(BASEMAP_SOURCE)) {
          instance.addSource(BASEMAP_SOURCE, {
            type: 'vector',
            url: BASEMAP_TILEJSON,
            attribution: '© OpenStreetMap contributors · OpenFreeMap',
          });
        }
        // Beneath the cells so the data always reads on top.
        const beforeId = instance.getLayer(FILL_LAYER) ? FILL_LAYER : undefined;
        for (const layer of BASEMAP_LAYERS) {
          if (!instance.getLayer(layer.id)) {
            instance.addLayer(layer, beforeId);
          }
        }
      } else {
        for (const layer of BASEMAP_LAYERS) {
          if (instance.getLayer(layer.id)) instance.removeLayer(layer.id);
        }
      }
    } catch (cause) {
      // A missing basemap is cosmetic; never let it break the screen.
      console.warn('[Aarnya] basemap unavailable', cause);
      setBasemapFailed(true);
    }
  }, [ready, showBasemap]);

  // ---- documented interaction sites ----
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    try {
      if (!instance.getSource(SITES_SOURCE)) {
        instance.addSource(SITES_SOURCE, {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: incidents.map((i) => ({
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: [i.lon, i.lat] },
              properties: {
                place: i.place,
                date: i.date_label,
                in_grid: i.in_grid,
              },
            })),
          },
        });
      }
      if (!instance.getLayer(SITES_LAYER)) {
        instance.addLayer({
          id: SITES_LAYER,
          type: 'circle',
          source: SITES_SOURCE,
          paint: {
            'circle-radius': 4,
            'circle-color': '#273528',
            'circle-stroke-color': '#F7F2E8',
            'circle-stroke-width': 1.5,
            // Sites outside the grid are drawn hollow, so the limitation is
            // visible on the map and not only in the text.
            'circle-opacity': [
              'case',
              ['boolean', ['get', 'in_grid'], false],
              1,
              0.25,
            ],
          },
        });
      }
      instance.setLayoutProperty(
        SITES_LAYER,
        'visibility',
        showSites ? 'visible' : 'none',
      );
    } catch (cause) {
      console.warn('[Aarnya] documented sites unavailable', cause);
    }
  }, [ready, incidents, showSites]);

  // ---- report pins, coloured by verification state ----
  //
  // Optional. The colour carries the asymmetry rule onto the map: an
  // unverified pin is amber and a rejected one is a hollow outline, so a
  // glance never mistakes a lead for evidence.
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const collection = {
      type: 'FeatureCollection' as const,
      features: (pins ?? []).map((pin) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [pin.lon, pin.lat] },
        properties: { id: pin.id, state: pin.state },
      })),
    };
    try {
      const existing = instance.getSource(PINS_SOURCE);
      if (existing && 'setData' in existing) {
        (existing as maplibregl.GeoJSONSource).setData(collection);
      } else {
        instance.addSource(PINS_SOURCE, { type: 'geojson', data: collection });
      }
      if (!instance.getLayer(PINS_LAYER)) {
        instance.addLayer({
          id: PINS_LAYER,
          type: 'circle',
          source: PINS_SOURCE,
          paint: {
            'circle-radius': 5,
            'circle-color': [
              'match',
              ['get', 'state'],
              'verified', '#2B7449',
              'rejected', '#EDE6D6',
              'draft', '#273528',
              '#905A19',
            ],
            'circle-stroke-width': 1.5,
            'circle-stroke-color': [
              'match',
              ['get', 'state'],
              'verified', '#1F5737',
              'rejected', '#8A9680',
              'draft', '#273528',
              '#6E440F',
            ],
            'circle-opacity': 0.95,
          },
        });
      }
    } catch (cause) {
      console.warn('[Aarnya] report pins unavailable', cause);
    }
  }, [ready, pins]);

  // ---- click-to-place, for the report intake map ----
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !onMapClick) return;
    const handler = (event: maplibregl.MapMouseEvent) => {
      onMapClick(event.lngLat.lat, event.lngLat.lng);
    };
    instance.on('click', handler);
    instance.getCanvas().style.cursor = 'crosshair';
    return () => {
      instance.off('click', handler);
      const canvas = instance.getCanvas();
      if (canvas) canvas.style.cursor = '';
    };
  }, [ready, onMapClick]);

  // ---- theme changes recolour in place ----
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !instance.getLayer(FILL_LAYER)) return;
    try {
      instance.setPaintProperty(FILL_LAYER, 'fill-color', fillColor(theme));
    } catch (cause) {
      console.warn('[Aarnya] could not recolour cells', cause);
    }
  }, [ready, theme]);

  // ---- hover and click ----
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;

    let hovered: string | number | undefined;

    const clearHover = () => {
      if (hovered !== undefined) {
        try {
          instance.setFeatureState(
            { source: SOURCE_ID, id: hovered },
            { hover: false },
          );
        } catch {
          /* source may be gone during teardown */
        }
        hovered = undefined;
      }
      setHover(null);
    };

    const onMove = (
      event: maplibregl.MapMouseEvent & { features?: MapGeoJSONFeature[] },
    ) => {
      const feature = event.features?.[0];
      if (!feature) {
        clearHover();
        return;
      }
      const id = feature.id;
      if (id !== hovered) {
        if (hovered !== undefined) {
          instance.setFeatureState(
            { source: SOURCE_ID, id: hovered },
            { hover: false },
          );
        }
        hovered = id;
        if (id !== undefined) {
          instance.setFeatureState({ source: SOURCE_ID, id }, { hover: true });
        }
      }
      setHover({
        props: feature.properties as unknown as CellProps,
        x: event.point.x,
        y: event.point.y,
      });
      instance.getCanvas().style.cursor = 'pointer';
    };

    const onLeave = () => {
      instance.getCanvas().style.cursor = '';
      clearHover();
    };

    const onClick = (
      event: maplibregl.MapMouseEvent & { features?: MapGeoJSONFeature[] },
    ) => {
      const feature = event.features?.[0];
      onSelect?.(
        feature ? (feature.properties as unknown as CellProps) : null,
      );
    };

    instance.on('mousemove', FILL_LAYER, onMove);
    instance.on('mouseleave', FILL_LAYER, onLeave);
    instance.on('click', FILL_LAYER, onClick);

    return () => {
      instance.off('mousemove', FILL_LAYER, onMove);
      instance.off('mouseleave', FILL_LAYER, onLeave);
      instance.off('click', FILL_LAYER, onClick);
    };
  }, [ready, onSelect]);

  // ---- feature state for ranked / selected cells ----
  const rankedKey = (highlight ?? []).join(',');
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !instance.getSource(SOURCE_ID)) return;
    const ids = rankedKey ? rankedKey.split(',') : [];
    try {
      instance.removeFeatureState({ source: SOURCE_ID });
      for (const id of ids) {
        instance.setFeatureState(
          { source: SOURCE_ID, id },
          { ranked: true },
        );
      }
      if (selected) {
        instance.setFeatureState(
          { source: SOURCE_ID, id: selected },
          { ranked: ids.includes(selected), selected: true },
        );
      }
    } catch (cause) {
      console.warn('[Aarnya] could not set feature state', cause);
    }
  }, [ready, rankedKey, selected]);

  // ---- keep the data in sync if the collection is replaced ----
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const source = instance.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (!source?.setData) return;
    try {
      source.setData(cells as unknown as GeoJSON.FeatureCollection);
    } catch (cause) {
      console.warn('[Aarnya] could not update cell data', cause);
    }
  }, [ready, cells]);

  if (fatal) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-bg p-4 text-center">
        <span className="text-xs uppercase tracking-wider text-tier-red">
          Map unavailable
        </span>
        <p className="max-w-xs text-xs leading-snug text-dim">{fatal}</p>
        <p className="max-w-xs text-xs leading-snug text-dim">
          The register, charts and all other screens remain fully usable.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-bg">
      <div ref={container} className="h-full w-full" data-testid="cell-map" />

      {!ready ? (
        <div className="absolute inset-0 flex items-center justify-center bg-bg">
          <span className="text-2xs uppercase tracking-wider text-dim">
            Initialising map
          </span>
        </div>
      ) : null}

      {basemapFailed ? (
        <div className="pointer-events-none absolute left-2 top-2 border border-amber/40 bg-bg/90 px-1.5 py-0.5 text-2xs text-amber">
          Basemap offline · cells still rendering
        </div>
      ) : null}

      {hover ? <CellTooltip hover={hover} theme={theme} /> : null}
    </div>
  );
}

/**
 * Hover tooltip. Reads the feature properties MapLibre hands back, which
 * arrive as strings for booleans, so each value is normalised before display.
 */
function CellTooltip({ hover, theme }: { hover: HoverInfo; theme: Theme }) {
  const p = hover.props;
  const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };

  const ndvi = num(p.ndvi_loss);
  const rows: { label: string; value: string; strong?: boolean }[] = [
    {
      label: 'Exposure',
      value: `${dec(num(p.exposure), 1)} / 100`,
      strong: theme === 'tier',
    },
    {
      label: 'Interface',
      value: dec(num(p.interface), 3),
      strong: theme === 'interface',
    },
    {
      label: 'NDVI change',
      value: ndvi === null ? 'no data' : signed(ndvi, 4),
      strong: theme === 'ndvi_loss',
    },
    {
      label: 'People / km²',
      value: int(num(p.people)),
      strong: theme === 'people',
    },
    { label: 'Forest', value: pct(num(p.forest)), strong: theme === 'forest' },
    { label: 'Built-up', value: pct(num(p.builtup)) },
  ];

  // Keep the tooltip inside the map: flip it when near the right or bottom.
  const flipX = hover.x > 230;
  const flipY = hover.y > 300;

  return (
    <div
      className="pointer-events-none absolute z-10 w-[198px] border border-line-2 bg-bg/96 p-2"
      style={{
        left: flipX ? hover.x - 206 : hover.x + 10,
        top: flipY ? hover.y - 172 : hover.y + 10,
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="num text-xs font-semibold text-text">{p.cell_id}</span>
        <span
          className="text-2xs uppercase tracking-wider"
          style={{ color: TIER_COLOR[p.tier] }}
        >
          {p.tier_label}
        </span>
      </div>
      <div className="num mt-0.5 text-2xs text-dim">
        {coord(Number(p.lon), Number(p.lat))}
      </div>
      <dl className="mt-1.5 space-y-0.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-2">
            <dt
              className={
                row.strong
                  ? 'text-2xs text-muted'
                  : 'text-2xs text-dim'
              }
            >
              {row.label}
            </dt>
            <dd
              className={
                row.strong
                  ? 'num text-2xs font-semibold text-text'
                  : 'num text-2xs text-muted'
              }
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {p.nearest_locality ? (
        <div className="mt-1.5 truncate border-t border-line pt-1 text-2xs text-dim">
          near {p.nearest_locality}
        </div>
      ) : null}
    </div>
  );
}
