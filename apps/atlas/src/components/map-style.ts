import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from 'maplibre-gl';
import { TOWN_PLAN_ZOOM, VILLAGE_ZOOM } from '@worldforge/core/towns/manager';

const INK = '#3f3126';
const PAPER = '#f4ecd8';
const e = (x: unknown) => x as ExpressionSpecification;
const ppm = (metres: unknown) => ['*', metres, ['get', 'ppm20']];

/** Line width: `minPx` at zoom 12, growing into minPx + true width in metres (from `ppm20`) at high zoom. */
const physWidth = (minPx: unknown, metres: unknown) =>
  e(['interpolate', ['exponential', 2], ['zoom'], 12, minPx, 20, ['+', minPx, ppm(metres)]]);

const ROAD_PX = ['match', ['get', 'cls'], 'major', 2.2, 'minor', 1.5, 'street', 1, 'path', 0.6, 1];
const ROAD_M = ['match', ['get', 'cls'], 'major', 7, 'minor', 5, 'street', 6, 'path', 1.6, 3.5];
const roadWidth = (casingPx: number) => e([
  'interpolate', ['exponential', 2], ['zoom'],
  3, ['*', ROAD_PX, 0.35],
  7, ['*', ROAD_PX, 0.7],
  12, ROAD_PX,
  14, ['+', ROAD_PX, casingPx, ['/', ppm(ROAD_M), 64]],
  20, ['+', ROAD_PX, casingPx, ppm(ROAD_M)],
]);
const ROAD_OPACITY = e([
  'interpolate', ['linear'], ['zoom'],
  2.5, ['match', ['get', 'cls'], 'major', 0.85, 0],
  4.5, ['match', ['get', 'cls'], 'major', 0.85, 0],
  5.5, 0.85,
]);
const LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const;
/** Zoom from which plans are drawn illustrated, when that style is on. */
export const ILL_ZOOM = 13.6;
const fadeIn = (z0: number, z1: number) => e(['interpolate', ['linear'], ['zoom'], z0, 0, z1, 1]);
const fadeOut = (z0: number, z1: number) => e(['interpolate', ['linear'], ['zoom'], z0, 1, z1, 0]);
const kind = (...kinds: string[]) => e(['in', ['get', 'kind'], ['literal', kinds]]) as FilterSpecification;

const roadCasing = (id: string, source: string, filter?: FilterSpecification): LayerSpecification => ({
  id: `${id}-casing`, type: 'line', source, layout: LINE_LAYOUT, ...(filter ? { filter } : {}),
  paint: { 'line-color': '#6b4f36', 'line-width': roadWidth(1.6), 'line-opacity': ROAD_OPACITY },
});
const roadFill = (id: string, source: string, filter?: FilterSpecification): LayerSpecification => ({
  id: `${id}-fill`, type: 'line', source, minzoom: 12.5, layout: LINE_LAYOUT, ...(filter ? { filter } : {}),
  paint: { 'line-color': '#f1e7cd', 'line-width': roadWidth(0), 'line-opacity': fadeIn(12.5, 13.5) },
});

const EMPTY = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } as const;

export const SETTLEMENT_SOURCES = { roads: EMPTY, sites: EMPTY, regional: EMPTY, plans: EMPTY };

/** Plan ground cover, drawn under the rivers. */
export const PLAN_GROUND_LAYERS: LayerSpecification[] = [
  {
    // Streets and alleys: cobbles inside the walls, beaten earth in the suburbs.
    id: 'plan-paving', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('paving'),
    paint: {
      'fill-color': e(['match', ['get', 'surface'], 'dirt', '#d9c9a2', '#ddd3bb']),
      'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3),
    },
  },
  {
    // Block interiors behind the houses: yards and gardens.
    id: 'plan-yards', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('yard'),
    paint: {
      'fill-color': e(['match', ['get', 'surface'], 'garden', '#cfd3a2', '#d3cba6']),
      'fill-outline-color': '#b9ab86',
      'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3),
    },
  },
  {
    id: 'plan-fields', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('field'),
    paint: {
      'fill-color': e(['interpolate', ['linear'], ['get', 'tone'], 0, '#e2d8aa', 1, '#d0d49d']),
      'fill-outline-color': '#b8a77c',
      'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3),
    },
  },
  {
    id: 'plan-furrows', type: 'line', source: 'plans', minzoom: 13.5, filter: kind('furrow'),
    paint: { 'line-color': '#c2b385', 'line-width': e(['interpolate', ['linear'], ['zoom'], 13.5, 0.4, 16, 0.8, 19, 1.4]) },
  },
  {
    // Vineyards: green-gold ground with rows of vines.
    id: 'plan-vineyards', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('vineyard'),
    paint: { 'fill-color': '#d3d39c', 'fill-outline-color': '#a3a06c', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-vinerows', type: 'line', source: 'plans', minzoom: 13.5, filter: kind('vinerow'),
    paint: { 'line-color': '#5f7a36', 'line-width': e(['interpolate', ['linear'], ['zoom'], 13.5, 0.6, 16, 1.2, 19, 2.2]), 'line-dasharray': [0.7, 0.9] },
  },
  {
    id: 'plan-plaza', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('plaza'),
    paint: { 'fill-color': '#f4ecd9', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    // A village's market square: beaten earth and cobbles where the lanes meet.
    id: 'plan-square', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('square'),
    paint: { 'fill-color': '#e2d5b4', 'fill-outline-color': '#b9ab86', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    // Greens and graveyards lie over the paving of the plazas they stand in (a cloister garth,
    // a castle's tiltyard).
    id: 'plan-green', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('green'),
    paint: { 'fill-color': '#cfd8a4', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    // An arena's sand (D4), within its stands.
    id: 'plan-sand', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('sand'),
    paint: { 'fill-color': '#e3d0a0', 'fill-outline-color': '#b9a170', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-graveyard', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('graveyard'),
    paint: { 'fill-color': '#c3c9a0', 'fill-outline-color': '#8d955f', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    // A delve's districts and great avenue under the mountain, shown faintly behind its gate.
    id: 'plan-underhall', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM,
    filter: e(['all', ['==', ['get', 'kind'], 'underhall'], ['==', ['geometry-type'], 'Polygon']]) as FilterSpecification,
    paint: { 'fill-color': '#5a4a3a', 'fill-opacity': e(['interpolate', ['linear'], ['zoom'], TOWN_PLAN_ZOOM, 0, 12.6, 0.08]) },
  },
  {
    id: 'plan-underhall-line', type: 'line', source: 'plans', minzoom: TOWN_PLAN_ZOOM,
    filter: e(['all', ['==', ['get', 'kind'], 'underhall'], ['==', ['geometry-type'], 'LineString']]) as FilterSpecification,
    paint: {
      'line-color': '#5a4a3a', 'line-dasharray': [3, 2],
      'line-width': physWidth(0.8, ['get', 'w']),
      'line-opacity': e(['interpolate', ['linear'], ['zoom'], TOWN_PLAN_ZOOM, 0, 12.6, ['case', ['>', ['get', 'w'], 0], 0.12, 0.45]]),
    },
  },
  {
    // A burrow's grassy mound, under the turfed roof of the burrow itself.
    id: 'plan-mound', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('mound'),
    paint: { 'fill-color': '#bfca93', 'fill-outline-color': '#8d9a62', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    // A canal city's waterways: water between stone quays.
    id: 'plan-canal-quay', type: 'line', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('canal'), layout: LINE_LAYOUT,
    paint: { 'line-color': '#8f8370', 'line-width': physWidth(1.6, ['+', ['get', 'w'], 1.2]), 'line-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-canal', type: 'line', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('canal'), layout: LINE_LAYOUT,
    paint: { 'line-color': '#a9c3cc', 'line-width': physWidth(1, ['get', 'w']), 'line-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-bridge', type: 'fill', source: 'plans', minzoom: 13, filter: kind('bridge'),
    paint: { 'fill-color': '#d8ccb0', 'fill-outline-color': INK, 'fill-opacity': fadeIn(13, 13.6) },
  },
  {
    // A ruined quarter's roofless shells.
    id: 'plan-ruin', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('ruin'),
    paint: { 'fill-color': '#d9cfba', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-ruin-walls', type: 'line', source: 'plans', minzoom: 13, filter: kind('ruin'),
    paint: { 'line-color': INK, 'line-width': e(['interpolate', ['linear'], ['zoom'], 13, 0.5, 17, 1.4]), 'line-dasharray': [2, 1.2], 'line-opacity': fadeIn(13, 13.6) },
  },
  {
    // Ground beaten bare round an army's camp.
    id: 'plan-trodden', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('trodden'),
    paint: { 'fill-color': '#d8caa4', 'fill-opacity': e(['interpolate', ['linear'], ['zoom'], TOWN_PLAN_ZOOM, 0, 12.3, 0.8]) },
  },
  {
    id: 'plan-garden', type: 'fill', source: 'plans', minzoom: 13, filter: kind('garden'),
    paint: { 'fill-color': '#bcc68a', 'fill-outline-color': '#8d955f', 'fill-opacity': fadeIn(13, 13.6) },
  },
  {
    // Hedgerows: a dotted line of bushes round some fields.
    id: 'plan-hedges', type: 'line', source: 'plans', minzoom: 13, filter: kind('hedge'),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#86a064',
      'line-width': physWidth(0.8, 2.2),
      'line-dasharray': [0.6, 0.9],
      'line-opacity': fadeIn(13, 13.6),
    },
  },
  {
    id: 'plan-spoil', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('spoil'),
    paint: { 'fill-color': '#c0b9a8', 'fill-outline-color': '#6f675a', 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-ditch', type: 'line', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('ditch'), layout: LINE_LAYOUT,
    paint: { 'line-color': '#a29d78', 'line-width': physWidth(1, ['get', 'w']), 'line-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-contours', type: 'line', source: 'plans', minzoom: 12.5, filter: kind('contour'), layout: LINE_LAYOUT,
    paint: {
      'line-color': '#9c8462',
      'line-width': e(['interpolate', ['linear'], ['zoom'], 13, 0.5, 17, 0.9]),
      'line-opacity': e(['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.3, 0.45]),
    },
  },
];

/** Roads, tracks, streets, buildings, walls and trees, drawn above the rivers (so roads cross on bridges). */
export const SETTLEMENT_LAYERS: LayerSpecification[] = [
  roadCasing('roads', 'roads'),
  roadCasing('tracks', 'regional', e(['==', ['geometry-type'], 'LineString']) as FilterSpecification),
  roadCasing('plan-roads', 'plans', kind('road', 'street')),
  roadFill('roads', 'roads'),
  roadFill('tracks', 'regional', e(['==', ['geometry-type'], 'LineString']) as FilterSpecification),
  roadFill('plan-roads', 'plans', kind('road', 'street')),
  {
    id: 'plan-piers', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('pier'),
    paint: { 'fill-color': '#b39167', 'fill-outline-color': INK, 'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-boats', type: 'fill', source: 'plans', minzoom: 12.5, filter: kind('boat'),
    paint: { 'fill-color': '#8d6b47', 'fill-outline-color': INK, 'fill-opacity': fadeIn(12.5, 13.2) },
  },
  {
    id: 'plan-logs', type: 'fill', source: 'plans', minzoom: 13, filter: kind('logs'),
    paint: { 'fill-color': '#a57d52', 'fill-outline-color': INK, 'fill-opacity': fadeIn(13, 13.6) },
  },
  {
    id: 'plan-mine', type: 'fill', source: 'plans', minzoom: 12.5, filter: kind('mine'),
    paint: { 'fill-color': INK, 'fill-opacity': fadeIn(12.5, 13.2) },
  },
  {
    id: 'plan-stumps', type: 'circle', source: 'plans', minzoom: 14, filter: kind('stump'),
    paint: {
      'circle-color': '#b48d5e',
      'circle-radius': physWidth(0.5, ['get', 'r']),
      'circle-stroke-color': INK,
      'circle-stroke-width': 0.4,
      'circle-opacity': fadeIn(14, 14.6),
      'circle-stroke-opacity': fadeIn(14, 14.6),
    },
  },
  {
    // Market stalls, tents and wagons.
    id: 'plan-stalls', type: 'fill', source: 'plans', minzoom: 13, filter: kind('stall', 'tent', 'wagon'),
    paint: {
      'fill-color': e(['match', ['get', 'kind'],
        'stall', ['match', ['get', 'tone'], 1, '#c98f6b', 2, '#b4b07a', 3, '#9fb0bf', '#d6b48a'],
        'wagon', '#9b7a52', ['case', ['has', 'big'], '#c9a46e', '#ece0c2']]),
      'fill-outline-color': INK,
      'fill-opacity': fadeIn(13, 13.6),
    },
  },
  {
    id: 'plan-horses', type: 'fill', source: 'plans', minzoom: 14.5, filter: kind('horse'),
    paint: { 'fill-color': '#7a5c40', 'fill-opacity': fadeIn(14.5, 15.2) },
  },
  {
    id: 'plan-picket', type: 'line', source: 'plans', minzoom: 14, filter: kind('picket'),
    paint: { 'line-color': INK, 'line-width': 0.6, 'line-opacity': fadeIn(14, 14.6) },
  },
  {
    // A watermill's wheel in the stream.
    id: 'plan-millwheel', type: 'fill', source: 'plans', minzoom: 13, filter: kind('millwheel'),
    paint: { 'fill-color': '#8d6b47', 'fill-outline-color': INK, 'fill-opacity': fadeIn(13, 13.6) },
  },
  {
    id: 'plan-graves', type: 'fill', source: 'plans', minzoom: 14.5, filter: kind('grave'),
    paint: { 'fill-color': '#a8a291', 'fill-outline-color': INK, 'fill-opacity': fadeIn(14.5, 15.2) },
  },
  {
    // A step pyramid's platforms, paler toward the top, and its stair.
    id: 'plan-pyramid', type: 'fill', source: 'plans', minzoom: 13, filter: kind('pyramid'),
    paint: {
      'fill-color': e(['match', ['get', 'tier'], 0, '#b9a98a', 1, '#c4b597', 2, '#cfc1a4', 3, '#d9ccb1', 4, '#e2d7be', 9, '#a8987a', '#d0c3a6']),
      'fill-outline-color': INK,
      'fill-opacity': fadeIn(13, 13.6),
    },
  },
  {
    // An elven tree town (towns/treetown.ts): the crowns of the great trees its houses are built
    // among, their trunks, and the platforms of the houses up in the trees.
    id: 'plan-canopy', type: 'fill', source: 'plans', minzoom: 13, filter: kind('canopy'),
    paint: { 'fill-color': e(['match', ['get', 'tree'], 'top', '#6f8c52', '#7f9a5c']), 'fill-outline-color': '#4d5e36', 'fill-opacity': e(['interpolate', ['linear'], ['zoom'], 13, 0, 13.8, 0.85]) },
  },
  {
    id: 'plan-trunk', type: 'fill', source: 'plans', minzoom: 13.5, filter: kind('trunk'),
    paint: { 'fill-color': '#7a5c40', 'fill-outline-color': INK, 'fill-opacity': fadeIn(13.5, 14) },
  },
  {
    id: 'plan-platform', type: 'fill', source: 'plans', minzoom: 13, filter: kind('platform'),
    paint: { 'fill-color': '#b8956a', 'fill-outline-color': INK, 'fill-opacity': fadeIn(13, 13.8) },
  },
  {
    // Illustrated plans (towns/illustrate.ts): shadows on the ground, under the raised buildings.
    // Below ILL_ZOOM the plain plan is drawn instead (the buildings are too small to raise).
    id: 'ill-shadow', type: 'fill', source: 'plans', minzoom: ILL_ZOOM, filter: kind('ills'), layout: { visibility: 'none' },
    paint: { 'fill-color': INK, 'fill-antialias': false, 'fill-opacity': e(['interpolate', ['linear'], ['zoom'], ILL_ZOOM, 0, ILL_ZOOM + 0.4, 0.15]) },
  },
  {
    id: 'plan-buildings', type: 'fill', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('building'),
    paint: {
      // Notable buildings are washed a little warmer so they stand out from the terraces.
      'fill-color': e(['case', ['has', 'role'],
        ['match', ['get', 'role'], ['inn', 'tavern'], '#c9a283', 'apothecary', '#bdb38a', 'witch', '#a7a07c', ['townhall', 'guildhall', 'library', 'guild:adventurers', 'guild:warriors', 'guild:cartographers', 'guild:alchemists', 'guild:mages', 'guild:masons', 'guild:smiths', 'guild:weavers', 'guild:physicians', 'order:knights', 'order:hunters', 'order:assassins', 'order:mercenaries', 'order:traders', 'order:bards', 'order:explorers', 'guild:vintners'], '#b8a689', 'winepress', '#b89a8a', ['university', 'college'], '#b29c86', 'barracks', '#b3a38f', 'magetower', '#a99bb3', 'countinghouse', '#c2a978', 'foundry', '#a8978a', 'shrine', '#bba27c', '#c6b08e'],
        ['has', 'burrow'], '#a5b47a',
        ['match', ['get', 'use'], 'temple', '#b6a383', 'keep', '#a8957a', 'mill', '#bfa986', 'witch', '#a7a07c', '#cdbd9c']]),
      'fill-outline-color': INK,
      'fill-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3),
    },
  },
  {
    // Walkways from tree to tree between the houses up in the canopy.
    id: 'plan-walkways', type: 'line', source: 'plans', minzoom: 13.5, filter: kind('walkway'), layout: LINE_LAYOUT,
    paint: { 'line-color': '#7a5636', 'line-width': physWidth(0.8, 1.1), 'line-opacity': fadeIn(13.5, 14) },
  },
  {
    // Illustrated plans: the walls and roofs of every building, town walls, towers and trees,
    // made from the north southward so the nearer overlap those behind.
    id: 'ill-faces', type: 'fill', source: 'plans', minzoom: ILL_ZOOM, filter: kind('ill'),
    // They are drawn in the order the plan gives them (no sort key, which would draw each face apart).
    layout: { visibility: 'none' },
    paint: {
      'fill-color': e(['to-color', ['get', 'c']]),
      // Each face's ink edge is a face of its own (see towns/illustrate.ts); this only smooths the edges.
      'fill-outline-color': e(['to-color', ['get', 'c']]),
      // Figures (`fig`) come in last, once they are large enough to make out.
      'fill-opacity': e(['interpolate', ['linear'], ['zoom'], ILL_ZOOM, 0, ILL_ZOOM + 0.4, ['case', ['has', 'fig'], 0, 1], 15, ['case', ['has', 'fig'], 0, 1], 15.5, 1]),
    },
  },
  {
    // A windmill's sails, crossed over its round tower.
    id: 'plan-sails', type: 'line', source: 'plans', minzoom: 13, filter: kind('sails'), layout: LINE_LAYOUT,
    paint: { 'line-color': INK, 'line-width': physWidth(0.8, 1.2), 'line-opacity': fadeIn(13, 13.6) },
  },
  {
    // Standing stones, carved totems and a fire at a holy place.
    id: 'plan-holy-marks', type: 'circle', source: 'plans', minzoom: 13, filter: kind('menhir', 'totem', 'fire'),
    paint: {
      'circle-color': e(['match', ['get', 'kind'], 'totem', '#8b3a2a', 'fire', '#d9822b', '#8f8a80']),
      'circle-radius': physWidth(1, ['get', 'r']),
      'circle-stroke-color': INK,
      'circle-stroke-width': e(['interpolate', ['linear'], ['zoom'], 13, 0.4, 17, 1]),
      'circle-opacity': fadeIn(13, 13.6),
      'circle-stroke-opacity': fadeIn(13, 13.6),
    },
  },
  {
    // Wells and market fountains: a ring of stone round dark water.
    id: 'plan-wells', type: 'circle', source: 'plans', minzoom: 13, filter: kind('well', 'fountain'),
    paint: {
      'circle-color': e(['match', ['get', 'kind'], 'fountain', '#6c93b0', '#4f6f86']),
      'circle-radius': physWidth(1.2, ['get', 'r']),
      'circle-stroke-color': '#8c8172',
      'circle-stroke-width': e(['interpolate', ['linear'], ['zoom'], 13, 1, 17, 2.5]),
      'circle-opacity': fadeIn(13, 13.6),
      'circle-stroke-opacity': fadeIn(13, 13.6),
    },
  },
  {
    id: 'plan-walls', type: 'line', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('wall'), layout: LINE_LAYOUT,
    paint: { 'line-color': INK, 'line-width': physWidth(1.2, ['get', 'w']), 'line-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    // An arena's stands (D4): tiers of stone about the sand (the illustrated plan builds them up).
    id: 'plan-stands', type: 'line', source: 'plans', minzoom: TOWN_PLAN_ZOOM, filter: kind('stands'), layout: LINE_LAYOUT,
    paint: { 'line-color': '#a8987c', 'line-width': physWidth(1.2, ['get', 'w']), 'line-opacity': fadeIn(TOWN_PLAN_ZOOM, 12.3) },
  },
  {
    id: 'plan-towers', type: 'circle', source: 'plans', minzoom: 12.5, filter: kind('tower'),
    paint: { 'circle-color': INK, 'circle-radius': physWidth(1, ['get', 'r']), 'circle-opacity': fadeIn(12.5, 13.3) },
  },
  {
    id: 'plan-trees', type: 'circle', source: 'plans', minzoom: 13, filter: kind('tree'),
    paint: {
      'circle-color': '#97ad72',
      'circle-radius': physWidth(0.8, ['get', 'r']),
      'circle-stroke-color': INK,
      'circle-stroke-width': e(['interpolate', ['linear'], ['zoom'], 13, 0.3, 17, 0.8]),
      'circle-opacity': fadeIn(13, 13.8),
      'circle-stroke-opacity': fadeIn(13, 13.8),
    },
  },
];

/**
 * Layers drawn only in the illustrated plan style (from ILL_ZOOM), and the plain style's layers
 * it replaces there (still drawn below it).
 */
export const ILLUSTRATED_LAYERS = new Set(['ill-shadow', 'ill-faces']);
export const PLAIN_ONLY_LAYERS = new Set(['plan-walls', 'plan-stands', 'plan-towers', 'plan-trees', 'plan-sails', 'plan-canopy', 'plan-trunk', 'plan-platform', 'plan-walkways']);

/** City, town and village markers; they fade out as the plans fade in. */
export const MARKER_LAYERS: LayerSpecification[] = [
  {
    id: 'village-markers', type: 'circle', source: 'regional', minzoom: VILLAGE_ZOOM, maxzoom: 13.5,
    // Abandoned villages and prison forts are marked by their dungeon's icon instead.
    filter: e(['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'tier'], 'village'], ['!=', ['get', 'kind'], 'abandoned'], ['!=', ['get', 'kind'], 'prison'], ['!=', ['get', 'kind'], 'order']]) as FilterSpecification,
    paint: {
      // Colour by kind: fishing blue, logging green, mining grey, keep red, monastery hollow.
      'circle-color': e(['match', ['get', 'kind'],
        'fishing', '#3b6276', 'logging', '#4f6b39', 'mining', '#6e6a64', 'keep', '#9b3b2e', 'monastery', PAPER, 'tribal', '#8a5a3a', 'nomad', '#a8763a', 'camp', '#b0402c', 'shrine', '#c9a227', 'vineyard', '#7a2d4f', INK]),
      'circle-radius': e(['interpolate', ['linear'], ['zoom'],
        8, ['match', ['get', 'kind'], ['keep', 'monastery', 'camp', 'shrine'], 2, 1.5],
        12, ['match', ['get', 'kind'], ['keep', 'monastery', 'camp', 'shrine'], 4, 3]]),
      'circle-stroke-color': e(['match', ['get', 'kind'], 'monastery', INK, PAPER]),
      'circle-stroke-width': e(['match', ['get', 'kind'], 'monastery', 1.2, 0.8]),
      'circle-opacity': e(['interpolate', ['linear'], ['zoom'], VILLAGE_ZOOM, 0, 8.2, 1, 12.6, 1, 13.3, 0]),
      'circle-stroke-opacity': e(['interpolate', ['linear'], ['zoom'], VILLAGE_ZOOM, 0, 8.2, 1, 12.6, 1, 13.3, 0]),
    },
  },
  {
    id: 'town-markers', type: 'circle', source: 'sites', minzoom: 4.5, maxzoom: 13,
    filter: e(['==', ['get', 'tier'], 'town']) as FilterSpecification,
    paint: {
      'circle-color': PAPER,
      'circle-radius': e(['interpolate', ['linear'], ['zoom'], 5, 2, 9, 4, 12, 5]),
      'circle-stroke-color': INK,
      'circle-stroke-width': e(['interpolate', ['linear'], ['zoom'], 5, 0.8, 9, 1.3]),
      'circle-opacity': e(['interpolate', ['linear'], ['zoom'], 4.5, 0, 5.2, 1, 11.8, 1, 12.6, 0]),
      'circle-stroke-opacity': e(['interpolate', ['linear'], ['zoom'], 4.5, 0, 5.2, 1, 11.8, 1, 12.6, 0]),
    },
  },
  {
    id: 'city-markers', type: 'circle', source: 'sites', maxzoom: 13,
    filter: e(['==', ['get', 'tier'], 'city']) as FilterSpecification,
    paint: {
      'circle-color': PAPER,
      'circle-radius': e(['interpolate', ['linear'], ['zoom'], 2, 2.5, 6, 4.5, 10, 6.5]),
      'circle-stroke-color': INK,
      'circle-stroke-width': e(['interpolate', ['linear'], ['zoom'], 2, 1, 8, 1.8]),
      'circle-opacity': fadeOut(11.8, 12.6),
      'circle-stroke-opacity': fadeOut(11.8, 12.6),
    },
  },
  {
    id: 'city-dots', type: 'circle', source: 'sites', maxzoom: 13,
    filter: e(['==', ['get', 'tier'], 'city']) as FilterSpecification,
    paint: {
      'circle-color': INK,
      'circle-radius': e(['interpolate', ['linear'], ['zoom'], 2, 0.9, 6, 1.8, 10, 2.6]),
      'circle-opacity': fadeOut(11.8, 12.6),
    },
  },
];

export const RIVER_WIDTH = e([
  'interpolate', ['exponential', 2], ['zoom'],
  2, ['+', 0.4, ['*', 0.15, ['get', 'order']]],
  7, ['+', 1, ['*', 0.6, ['get', 'order']]],
  11, ['+', 2, ['get', 'order']],
  20, ['+', 2, ['get', 'order'], ppm(['get', 'widthM'])],
]);

/** Zoom from which cave and glade icons show. */
export const LAIR_ZOOM = 8.6;

/** Cave and glade icons (symbols drawn by `lairIcons`), from the `regional` source. */
export const LAIR_LAYERS: LayerSpecification[] = [
  {
    id: 'lair-icons', type: 'symbol', source: 'regional', minzoom: LAIR_ZOOM,
    filter: e(['==', ['get', 'tier'], 'lair']) as FilterSpecification,
    layout: {
      'icon-image': e(['coalesce', ['get', 'icon'], ['match', ['get', 'kind'], 'cave', 'lair-cave', 'glade', 'lair-glade', 'pass', 'lair-pass', ['concat', 'dun-', ['get', 'kind']]]]),
      'icon-size': e(['interpolate', ['linear'], ['zoom'], LAIR_ZOOM, 0.45, 12, 0.75, 16, 1]),
      'icon-allow-overlap': true,
      'icon-padding': 2,
    },
    // Fainter close in, where the map itself is laid over the ground on hover.
    paint: { 'icon-opacity': e(['interpolate', ['linear'], ['zoom'], LAIR_ZOOM, 0, LAIR_ZOOM + 0.6, 1, 16, 1, 17.5, 0.6]) },
  },
  // Sewer grates, catacomb stairs and secret wells drawn on town and village plans.
  {
    id: 'dentry-icons', type: 'symbol', source: 'plans', minzoom: 13.6,
    filter: e(['==', ['get', 'kind'], 'dentry']) as FilterSpecification,
    layout: {
      'icon-image': e(['concat', 'dun-', ['get', 'dkind']]),
      'icon-size': e(['interpolate', ['linear'], ['zoom'], 13.6, 0.5, 16, 0.75, 18, 0.9]),
      'icon-allow-overlap': true,
    },
    paint: { 'icon-opacity': e(['interpolate', ['linear'], ['zoom'], 13.6, 0, 14.2, 1]) },
  },
];

/**
 * Map icons for caves and glades, in the hand-drawn style of the fantasy map: a dark cave
 * mouth under a hatched hillock, and a ring of little trees round a clearing.
 */
/** Icons for the special features: geysers (a plume of steam), rainbow pools (rings of colour) and the cliff line's tick pattern. */
export function specialIcons(): { id: string; image: ImageData; pixelRatio: number }[] {
  const pr = 2;
  const make = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = w * pr;
    c.height = h * pr;
    const g = c.getContext('2d')!;
    g.scale(pr, pr);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    draw(g);
    return g.getImageData(0, 0, w * pr, h * pr);
  };
  const disc = (g: CanvasRenderingContext2D) => {
    g.fillStyle = 'rgba(244,236,216,0.9)';
    g.beginPath();
    g.arc(13, 13, 11.5, 0, Math.PI * 2);
    g.fill();
  };
  const geyser = make(26, 26, (g) => {
    disc(g);
    g.strokeStyle = '#3f3126';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(6, 21);
    g.lineTo(20, 21);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#4f7e96';
    for (const [x, y, r] of [[13, 15, 3], [11, 10.5, 2.6], [15, 7, 2.4], [12, 4.5, 1.8]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.beginPath();
    g.moveTo(13, 21);
    g.lineTo(13, 16);
    g.stroke();
  });
  const pool = make(26, 26, (g) => {
    disc(g);
    for (const [r, col] of [[9, '#c9602b'], [7, '#e2b13c'], [5, '#8fbf6a'], [3, '#2f8fa6']] as [number, string][]) {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(13, 14, r * 1.1, r * 0.8, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = '#3f3126';
    g.lineWidth = 1.1;
    g.beginPath();
    g.ellipse(13, 14, 9.9, 7.2, 0, 0, Math.PI * 2);
    g.stroke();
  });
  const ticks = make(12, 10, (g) => {
    g.strokeStyle = '#4a3a2c';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, 3);
    g.lineTo(12, 3);
    g.stroke();
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(3, 3);
    g.lineTo(5, 9);
    g.moveTo(9, 3);
    g.lineTo(10, 7);
    g.stroke();
  });
  // A sinkhole: a dark hole with hatched sides, falling away into the ground.
  const sink = make(26, 26, (g) => {
    disc(g);
    g.fillStyle = '#c9bea6';
    g.beginPath();
    g.ellipse(13, 14, 9, 6.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1f1a16';
    g.beginPath();
    g.ellipse(13, 15, 5.5, 3.8, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#3f3126';
    g.lineWidth = 1;
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      g.beginPath();
      g.moveTo(13 + Math.cos(a) * 8.6, 14 + Math.sin(a) * 6.2);
      g.lineTo(13 + Math.cos(a) * 6.2, 15 + Math.sin(a) * 4.4);
      g.stroke();
    }
    g.lineWidth = 1.1;
    g.beginPath();
    g.ellipse(13, 14, 9, 6.5, 0, 0, Math.PI * 2);
    g.stroke();
  });
  return [{ id: 'poi-geyser', image: geyser, pixelRatio: pr }, { id: 'poi-pool', image: pool, pixelRatio: pr }, { id: 'cliff-ticks', image: ticks, pixelRatio: pr }, { id: 'poi-sinkhole', image: sink, pixelRatio: pr }];
}

export function lairIcons(): { id: string; image: ImageData; pixelRatio: number }[] {
  const pr = 2, S = 30 * pr;
  const make = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.scale(pr, pr);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    draw(g);
    return g.getImageData(0, 0, S, S);
  };
  const cave = make((g) => {
    // Paper disc so the icon reads over any ground.
    g.fillStyle = 'rgba(244,236,216,0.9)';
    g.beginPath();
    g.arc(15, 16, 13, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(3.5, 23);
    g.quadraticCurveTo(7, 9, 15, 7);
    g.quadraticCurveTo(23, 9, 26.5, 23);
    g.stroke();
    g.lineWidth = 0.9;
    for (const [x, y] of [[7, 15], [9.5, 11.5], [21, 12], [23, 16]]) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 1.6, y + 2.6);
      g.stroke();
    }
    g.fillStyle = '#1f1a16';
    g.beginPath();
    g.moveTo(10, 23);
    g.quadraticCurveTo(10.5, 14.5, 15, 14);
    g.quadraticCurveTo(19.5, 14.5, 20, 23);
    g.closePath();
    g.fill();
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(3, 23);
    g.lineTo(27, 23);
    g.stroke();
  });
  const glade = make((g) => {
    g.fillStyle = 'rgba(244,236,216,0.9)';
    g.beginPath();
    g.arc(15, 15, 13.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e3e5b2';
    g.beginPath();
    g.arc(15, 15, 6, 0, Math.PI * 2);
    g.fill();
    for (let q = 0; q < 7; q++) {
      const a = (q / 7) * Math.PI * 2 - Math.PI / 2;
      const x = 15 + Math.cos(a) * 8.6, y = 15 + Math.sin(a) * 8.6;
      g.fillStyle = q % 2 ? '#6f8a4a' : '#5f7a3c';
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, 3.6, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  });
  // Groves in a mushroom forest (a ring of caps) and in a cursed wood (bare, grey crowns).
  const ringGrove = (fill: (q: number) => string, cap: boolean, bare: boolean) => make((g) => {
    g.fillStyle = 'rgba(244,236,216,0.9)';
    g.beginPath();
    g.arc(15, 15, 13.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = bare ? '#cfc9ae' : '#d9d4c2';
    g.beginPath();
    g.arc(15, 15, 6, 0, Math.PI * 2);
    g.fill();
    for (let q = 0; q < 7; q++) {
      const a = (q / 7) * Math.PI * 2 - Math.PI / 2;
      const x = 15 + Math.cos(a) * 8.6, y = 15 + Math.sin(a) * 8.6;
      g.fillStyle = fill(q);
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, 3.6, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (cap) {
        g.fillStyle = 'rgba(244,238,222,0.85)';
        g.beginPath();
        g.arc(x - 1, y - 1, 0.9, 0, Math.PI * 2);
        g.arc(x + 1.2, y + 0.6, 0.7, 0, Math.PI * 2);
        g.fill();
      }
      if (bare) {
        g.strokeStyle = 'rgba(43,36,32,0.8)';
        g.lineWidth = 0.7;
        g.beginPath();
        for (const t of [0, 2.1, 4.2]) {
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(t + q) * 3, y + Math.sin(t + q) * 3);
        }
        g.stroke();
      }
    }
  });
  const gladeFungal = ringGrove((q) => ['#8f5fa4', '#4c9a8c', '#7d6a8c', '#c47c52', '#72688c', '#6a7f86', '#a8566e'][q], true, false);
  const gladeCursed = ringGrove((q) => (q % 2 ? '#6d6a58' : '#5f5c4c'), false, true);
  const gladeDryad = ringGrove((q) => (q % 2 ? '#8fb85a' : '#c98fae'), false, false), gladeWitch = ringGrove((q) => (q % 2 ? '#3f4a3a' : '#5a4a5e'), false, true);
  // A desert oasis: a blue pool on sand, ringed by palms.
  const gladeOasis = make((g) => {
    g.fillStyle = 'rgba(244,236,216,0.9)';
    g.beginPath();
    g.arc(15, 15, 13.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e3cf98';
    g.beginPath();
    g.arc(15, 15, 11, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5d93b8';
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(15, 16, 6, 4.2, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    for (const [x, y] of [[7, 9], [22, 8], [24, 21], [6, 22]]) {
      g.strokeStyle = '#3f5232';
      g.lineWidth = 1.4;
      g.beginPath();
      for (let q = 0; q < 5; q++) {
        const a = (q / 5) * Math.PI * 2 - Math.PI / 2;
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * 3.6, y + Math.sin(a) * 3.6);
      }
      g.stroke();
    }
  });
  // A mountain pass: two peaks and the road over the saddle between them.
  const pass = make((g) => {
    g.fillStyle = 'rgba(244,236,216,0.92)';
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(15, 15, 13.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#d8cfbd';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(3.5, 23);
    g.lineTo(9.5, 8.5);
    g.lineTo(15, 16);
    g.lineTo(20.5, 7.5);
    g.lineTo(26.5, 23);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#f7f3ea';
    for (const [x, y] of [[9.5, 8.5], [20.5, 7.5]]) {
      g.beginPath();
      g.moveTo(x - 2.4, y + 4.2);
      g.lineTo(x, y);
      g.lineTo(x + 2.4, y + 4.2);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = '#8a6a3e';
    g.lineWidth = 1.4;
    g.setLineDash([1.6, 1.2]);
    g.beginPath();
    g.moveTo(11, 24);
    g.lineTo(16.5, 20);
    g.lineTo(13, 18.5);
    g.lineTo(15, 16.2);
    g.stroke();
    g.setLineDash([]);
  });
  // An abandoned village: roofless houses with broken gables.
  const abandoned = make((g) => {
    g.fillStyle = 'rgba(244,236,216,0.92)';
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(15, 15, 13.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#d8cfbd';
    g.lineWidth = 1.2;
    for (const [x, w, h] of [[5.5, 8, 8], [15.5, 9, 10]]) {
      g.beginPath();
      g.moveTo(x, 23);
      g.lineTo(x, 23 - h * 0.6);
      g.lineTo(x + w * 0.35, 23 - h);
      g.lineTo(x + w * 0.5, 23 - h * 0.8);
      g.lineTo(x + w * 0.62, 23 - h * 0.95);
      g.lineTo(x + w, 23 - h * 0.5);
      g.lineTo(x + w, 23);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = '#1f1a16';
      g.fillRect(x + w * 0.35, 23 - h * 0.45, w * 0.28, h * 0.45);
      g.fillStyle = '#d8cfbd';
    }
    g.strokeStyle = '#6f8a4a';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(14.5, 23);
    g.quadraticCurveTo(13.5, 18, 15.5, 15);
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(3.5, 23);
    g.lineTo(26.5, 23);
    g.stroke();
  });
  const disc = (g: CanvasRenderingContext2D) => {
    g.fillStyle = 'rgba(244,236,216,0.92)';
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(15, 15, 13.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.lineWidth = 1.4;
  };
  const tower = make((g) => {
    disc(g);
    g.fillStyle = '#d8cfbd';
    g.beginPath();
    g.moveTo(10, 25);
    g.lineTo(11, 11);
    g.lineTo(19, 11);
    g.lineTo(20, 25);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    for (const x of [10, 13.5, 17]) g.fillRect(x, 7.5, 3, 3.5);
    g.fillRect(14, 15, 2, 4);
  });
  // A prison: a squat crenellated keep with a barred window.
  const prison = make((g) => {
    disc(g);
    g.fillStyle = '#c9c0ae';
    g.beginPath();
    g.moveTo(7, 25);
    g.lineTo(7, 10);
    for (const x of [7, 11, 15, 19]) {
      g.lineTo(x, 7.5);
      g.lineTo(x + 2, 7.5);
      g.lineTo(x + 2, 10);
      g.lineTo(x + 4, 10);
    }
    g.lineTo(23, 10);
    g.lineTo(23, 25);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#1f1a16';
    g.fillRect(11, 13, 8, 7);
    g.strokeStyle = '#c9c0ae';
    g.lineWidth = 1.1;
    g.beginPath();
    for (const x of [13, 15, 17]) {
      g.moveTo(x, 13);
      g.lineTo(x, 20);
    }
    g.stroke();
  });
  // The strongholds of the organisations (lore/orders.ts).
  const keepShape = (g: CanvasRenderingContext2D, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(8, 24);
    g.lineTo(8, 12);
    for (const x of [8, 12.5, 17]) {
      g.lineTo(x, 9.5);
      g.lineTo(x + 2, 9.5);
      g.lineTo(x + 2, 12);
      g.lineTo(x + 4.5, 12);
    }
    g.lineTo(22, 12);
    g.lineTo(22, 24);
    g.closePath();
    g.fill();
    g.stroke();
  };
  // A hunters' school: a keep with crossed blades.
  const school = make((g) => {
    disc(g);
    keepShape(g, '#d8cfbd');
    g.strokeStyle = '#1f1a16';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(11, 22);
    g.lineTo(19, 14);
    g.moveTo(19, 22);
    g.lineTo(11, 14);
    g.stroke();
  });
  // A commandery: a keep with a red cross.
  const commandery = make((g) => {
    disc(g);
    keepShape(g, '#e8e0cc');
    g.fillStyle = '#9b2a22';
    g.fillRect(14, 14, 2.2, 9);
    g.fillRect(11, 16.5, 8.2, 2.2);
  });
  // A retreat: a monastery's arched front and bell.
  const retreat = make((g) => {
    disc(g);
    g.fillStyle = '#d8cfbd';
    g.beginPath();
    g.moveTo(8, 24);
    g.lineTo(8, 14);
    g.lineTo(15, 7);
    g.lineTo(22, 14);
    g.lineTo(22, 24);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#1f1a16';
    g.beginPath();
    g.arc(15, 15, 2.2, Math.PI, 0);
    g.lineTo(17.2, 18);
    g.lineTo(12.8, 18);
    g.closePath();
    g.fill();
    g.fillRect(13.5, 20, 3, 4);
  });
  // A winter camp: tents behind a palisade.
  const campIcon = make((g) => {
    disc(g);
    g.fillStyle = '#e8e0cc';
    for (const [x, w] of [[9, 7], [16, 8]]) {
      g.beginPath();
      g.moveTo(x - w / 2, 21);
      g.lineTo(x, 12);
      g.lineTo(x + w / 2, 21);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.strokeStyle = '#6b4a2e';
    g.lineWidth = 1.2;
    g.beginPath();
    for (let x = 6; x <= 24; x += 2) {
      g.moveTo(x, 25);
      g.lineTo(x, 21.5);
    }
    g.moveTo(5.5, 23);
    g.lineTo(24.5, 23);
    g.stroke();
  });
  // A druid circle: a ring of standing stones.
  const circle = make((g) => {
    disc(g);
    g.fillStyle = '#b9b2a2';
    for (let q = 0; q < 7; q++) {
      const a = (q / 7) * Math.PI * 2;
      const x = 15 + Math.cos(a) * 7.5, y = 16 + Math.sin(a) * 6;
      g.beginPath();
      g.rect(x - 1.3, y - 3, 2.6, 4);
      g.fill();
      g.stroke();
    }
    g.fillStyle = '#4f6b3a';
    g.beginPath();
    g.arc(15, 16, 1.6, 0, Math.PI * 2);
    g.fill();
  });
  const crypt = make((g) => {
    disc(g);
    g.fillStyle = '#d8cfbd';
    g.beginPath();
    g.moveTo(7, 24);
    g.lineTo(7, 14);
    g.lineTo(15, 8);
    g.lineTo(23, 14);
    g.lineTo(23, 24);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#1f1a16';
    g.beginPath();
    g.moveTo(12, 24);
    g.lineTo(12, 18);
    g.arc(15, 18, 3, Math.PI, 0);
    g.lineTo(18, 24);
    g.closePath();
    g.fill();
  });
  const ruin = make((g) => {
    disc(g);
    g.fillStyle = '#d8cfbd';
    g.beginPath();
    g.moveTo(6, 24);
    g.lineTo(6, 12);
    g.lineTo(9, 10);
    g.lineTo(10, 15);
    g.lineTo(13, 13);
    g.lineTo(14, 24);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(17, 24);
    g.lineTo(17, 16);
    g.lineTo(21, 14);
    g.lineTo(24, 17);
    g.lineTo(24, 24);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(4.5, 24);
    g.lineTo(25.5, 24);
    g.stroke();
  });
  const mine = make((g) => {
    disc(g);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(9, 22);
    g.lineTo(21, 10);
    g.moveTo(21, 22);
    g.lineTo(9, 10);
    g.stroke();
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(5.5, 13);
    g.quadraticCurveTo(9, 7, 13, 8);
    g.moveTo(24.5, 13);
    g.quadraticCurveTo(21, 7, 17, 8);
    g.stroke();
  });
  const sewer = make((g) => {
    disc(g);
    g.fillStyle = '#5d554b';
    g.beginPath();
    g.arc(15, 15, 8, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.strokeStyle = '#e8e0cc';
    g.lineWidth = 1.3;
    g.beginPath();
    for (const x of [11, 15, 19]) {
      g.moveTo(x, 9);
      g.lineTo(x, 21);
    }
    g.stroke();
  });
  const catacomb = make((g) => {
    disc(g);
    g.fillStyle = '#efe7d4';
    g.beginPath();
    g.arc(15, 13.5, 6.5, Math.PI, 0);
    g.lineTo(21.5, 17);
    g.lineTo(18.5, 17);
    g.lineTo(18.5, 21);
    g.lineTo(11.5, 21);
    g.lineTo(11.5, 17);
    g.lineTo(8.5, 17);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(12.3, 14, 1.6, 0, Math.PI * 2);
    g.arc(17.7, 14, 1.6, 0, Math.PI * 2);
    g.fill();
  });
  // A secret way down a village well: the well head with its winch, over dark water.
  const well = make((g) => {
    disc(g);
    g.fillStyle = '#2f3e4a';
    g.beginPath();
    g.ellipse(15, 18.5, 6.5, 3.2, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(9, 18);
    g.lineTo(9, 8);
    g.moveTo(21, 18);
    g.lineTo(21, 8);
    g.moveTo(8, 8.5);
    g.lineTo(22, 8.5);
    g.moveTo(15, 8.5);
    g.lineTo(15, 15.5);
    g.stroke();
    g.fillStyle = '#8d6b47';
    g.fillRect(13.3, 13.5, 3.4, 3);
    g.strokeRect(13.3, 13.5, 3.4, 3);
  });
  // A delve: a great door under a carved lintel in the mountainside.
  const delve = make((g) => {
    disc(g);
    g.fillStyle = '#9a9184';
    g.beginPath();
    g.moveTo(5, 23);
    g.lineTo(11, 7);
    g.lineTo(19, 7);
    g.lineTo(25, 23);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#2b2420';
    g.beginPath();
    g.moveTo(11.5, 23);
    g.lineTo(11.5, 15);
    g.arc(15, 15, 3.5, Math.PI, 0);
    g.lineTo(18.5, 23);
    g.closePath();
    g.fill();
    g.fillStyle = '#c9a227';
    g.fillRect(10, 10, 10, 1.6);
  });
  // A labyrinth's gatehouse (D3): a square maze in a disc, its heart marked in gold.
  const labyrinth = make((g) => {
    disc(g);
    g.strokeStyle = INK;
    g.lineWidth = 1.3;
    g.strokeRect(6.5, 6.5, 17, 17);
    g.beginPath();
    // The walls within: a few turns that read as a maze at a glance.
    for (const [x0, y0, x1, y1] of [[6.5, 11, 18, 11], [11, 11, 11, 19], [11, 19, 19, 19], [19, 15, 19, 19], [15, 15, 19, 15], [15, 6.5, 15, 8.5], [6.5, 15, 8.5, 15], [23.5, 11, 21, 11]]) {
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
    }
    g.stroke();
    g.fillStyle = '#c9a227';
    g.fillRect(13, 15.6, 2.4, 2.4);
    // The way in, a gap in the outer wall.
    g.fillStyle = 'rgba(244,236,216,1)';
    g.fillRect(12.4, 22.6, 3.4, 2);
  });
  // An endless dungeon (D5): a stair winding down into the dark.
  const endless = make((g) => {
    disc(g);
    g.fillStyle = '#1f1a16';
    g.beginPath();
    g.arc(15, 15, 4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.2;
    g.beginPath();
    for (let t = 0; t <= Math.PI * 3.4; t += 0.15) {
      const r = 11 - t * 0.62, x = 15 + r * Math.cos(t), y = 15 + r * Math.sin(t);
      if (t === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.lineWidth = 0.8;
    for (let t = 0.3; t < Math.PI * 3; t += 0.7) {
      const r0 = 11 - t * 0.62, r1 = r0 - 2.4;
      g.beginPath();
      g.moveTo(15 + r0 * Math.cos(t), 15 + r0 * Math.sin(t));
      g.lineTo(15 + r1 * Math.cos(t), 15 + r1 * Math.sin(t));
      g.stroke();
    }
  });
  return [
    { id: 'dun-labyrinth', image: labyrinth, pixelRatio: pr }, { id: 'dun-endless', image: endless, pixelRatio: pr },
    { id: 'dun-delve', image: delve, pixelRatio: pr },
    { id: 'dun-well', image: well, pixelRatio: pr },
    { id: 'lair-cave', image: cave, pixelRatio: pr }, { id: 'lair-glade', image: glade, pixelRatio: pr },
    { id: 'lair-glade-fungal', image: gladeFungal, pixelRatio: pr }, { id: 'lair-glade-cursed', image: gladeCursed, pixelRatio: pr }, { id: 'lair-glade-dryad', image: gladeDryad, pixelRatio: pr }, { id: 'lair-glade-witch', image: gladeWitch, pixelRatio: pr }, { id: 'lair-glade-oasis', image: gladeOasis, pixelRatio: pr },
    { id: 'lair-pass', image: pass, pixelRatio: pr }, { id: 'dun-abandoned', image: abandoned, pixelRatio: pr },
    { id: 'dun-tower', image: tower, pixelRatio: pr }, { id: 'dun-prison', image: prison, pixelRatio: pr },
    { id: 'dun-school', image: school, pixelRatio: pr }, { id: 'dun-commandery', image: commandery, pixelRatio: pr }, { id: 'dun-retreat', image: retreat, pixelRatio: pr },
    { id: 'dun-camp', image: campIcon, pixelRatio: pr }, { id: 'dun-circle', image: circle, pixelRatio: pr }, { id: 'dun-hold', image: commandery, pixelRatio: pr }, { id: 'dun-crypt', image: crypt, pixelRatio: pr }, { id: 'dun-ruin', image: ruin, pixelRatio: pr },
    { id: 'dun-mine', image: mine, pixelRatio: pr }, { id: 'dun-sewer', image: sewer, pixelRatio: pr }, { id: 'dun-catacomb', image: catacomb, pixelRatio: pr },
  ];
}

/** Political borders (`borders` source): a soft wash along realm borders, then inked lines by level. */
const lvl = (l: number) => e(['==', ['get', 'level'], l]) as FilterSpecification;
const BORDER_INK = '#7c2c20';
export const BORDER_LAYERS: LayerSpecification[] = [
  {
    id: 'border-wash', type: 'line', source: 'borders', filter: e(['all', ['>=', ['get', 'level'], 3], ['<=', ['get', 'level'], 4]]) as FilterSpecification, maxzoom: 10,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': 'rgba(160,52,36,0.2)',
      'line-width': e(['interpolate', ['linear'], ['zoom'], 1.5, ['match', ['get', 'level'], 4, 5, 3.5], 7, ['match', ['get', 'level'], 4, 12, 9]]),
      'line-blur': 2,
      'line-opacity': e(['interpolate', ['linear'], ['zoom'], 8, 1, 10, 0]),
    },
  },
  // Leagues and confederacies: a blue-green wash and a long-dashed line round the union.
  {
    id: 'border-league-wash', type: 'line', source: 'borders', filter: lvl(5), maxzoom: 9,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': 'rgba(47,85,96,0.22)', 'line-width': e(['interpolate', ['linear'], ['zoom'], 1.5, 4, 7, 10]), 'line-blur': 2 },
  },
  {
    id: 'border-league', type: 'line', source: 'borders', filter: lvl(5),
    layout: { 'line-join': 'round' },
    paint: { 'line-color': '#2f5560', 'line-width': e(['interpolate', ['linear'], ['zoom'], 1.5, 0.9, 8, 1.8]), 'line-dasharray': [6, 3], 'line-offset': 1.5 },
  },
  {
    id: 'border-4', type: 'line', source: 'borders', filter: lvl(4),
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': BORDER_INK, 'line-width': e(['interpolate', ['linear'], ['zoom'], 1.5, 1.2, 8, 2.6]), 'line-dasharray': [5, 1.5, 1, 1.5] },
  },
  {
    id: 'border-3', type: 'line', source: 'borders', filter: lvl(3),
    layout: { 'line-join': 'round' },
    paint: { 'line-color': BORDER_INK, 'line-width': e(['interpolate', ['linear'], ['zoom'], 1.5, 0.9, 8, 2]), 'line-dasharray': [4, 2] },
  },
  {
    id: 'border-2', type: 'line', source: 'borders', filter: lvl(2), minzoom: 3.8,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': BORDER_INK, 'line-width': e(['interpolate', ['linear'], ['zoom'], 4, 0.7, 9, 1.4]), 'line-dasharray': [3, 2.5],
      'line-opacity': e(['interpolate', ['linear'], ['zoom'], 3.8, 0, 4.6, 0.75]),
    },
  },
  {
    id: 'border-1', type: 'line', source: 'borders', filter: lvl(1), minzoom: 5.8, maxzoom: 12.5,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': BORDER_INK, 'line-width': e(['interpolate', ['linear'], ['zoom'], 6, 0.6, 10, 1.1]), 'line-dasharray': [0.2, 2.6],
      'line-opacity': e(['interpolate', ['linear'], ['zoom'], 5.8, 0, 6.6, 0.6, 11.5, 0.6, 12.5, 0]),
    },
  },
  {
    id: 'border-0', type: 'line', source: 'borders', filter: lvl(0), minzoom: 8, maxzoom: 13,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': BORDER_INK, 'line-width': e(['interpolate', ['linear'], ['zoom'], 8, 0.5, 11, 0.9]), 'line-dasharray': [0.1, 3.2],
      'line-opacity': e(['interpolate', ['linear'], ['zoom'], 8, 0, 8.8, 0.45, 12, 0.45, 13, 0]),
    },
  },
];
