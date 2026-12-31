/**
 * What the local map's modules share (local/chunk.ts, chunk-raster.ts): its scale, a town's plan
 * in local metres, a building laid on the tile grid, and the little geometry they use.
 */
import type { TownGate } from './town-gates';
import type { PlanFeature } from '../towns/plan';
import type { Settlement } from '../gen/settlements';
import type { Roof } from './roofs';

/** Metres in a level (a storey): the land's height and the floors of buildings go up in these. */
export const LEVEL_M = 3;
export const TILE_M = 1.5;
export const CHUNK = 64;

// ---- Plans in local metres -------------------------------------------------------------------

export interface LocalItem {
  i: number;
  kind: string;
  p: Record<string, string | number>;
  type: 'Polygon' | 'LineString' | 'Point';
  /** x, y pairs in local metres (y north). */
  xy: number[];
  f: PlanFeature;
}

export interface LocalPlan {
  site: Settlement;
  items: LocalItem[];
  /** Items by chunk key. */
  byChunk: Map<number, number[]>;
  /** Tiles ("x,y") of the small gaps left closed in by the houses (local/pockets.ts): no door opens onto them. */
  closed?: Set<string>;
  /** The gates of its walls (local/town-gates.ts). */
  gates: TownGate[];
}

export interface Seg {
  ax: number; ay: number; bx: number; by: number;
  /** Half-width, m. */
  hw: number;
  ground: string;
  /** Which stretch of the world's roads it is (none: a track's). */
  k?: number;
}

/** Road widths (m) by class, as the illustrated plans draw them. */
/** A river wider than this (half its width, m) cannot be forded: a deep channel on the local map, a swim on the travel map. */
export const FORD_HALF_M = 12;

/** A village's track may run on into the 1° blocks beside its own: so far (degrees of latitude; towns/config `villageLinkKm`). */
export const TRACK_DEG = 0.28;

export const ROAD_W: Record<string, number> = { major: 7, minor: 5, track: 3.5 };

export const ckey = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);

// ---- Buildings on the tile grid ----------------------------------------------------------------

/** What a building puts on each tile of its box. */
export const B_OUT = 0, B_FLOOR = 1, B_WALL = 2, B_DOOR = 3, B_WINDOW = 4, B_DOORWAY = 5;

export interface BuildingRaster {
  /** Order among the buildings (lower: older, keeps its interior where two meet). */
  order: string;
  x0: number; y0: number; w: number; h: number;
  kind: Uint8Array;
  /** Object on interior tiles (furniture, stairs). */
  obj: Uint8Array;
  /** Room per tile, -1 none. */
  room: Int16Array;
  floor: number;
  wall: number;
  /** Area label per room (and the last: the building itself). */
  areas: string[];
  /** The height of its one level floor (m): the ground's at its middle. */
  floorM: number;
  /** Its roof (none for a house in a tree's crown). */
  roof: Roof | null;
  /** Its floors above and below the ground floor. */
  floors: BuildingFloor[];
}

/** A floor of a building above or below its ground floor, on the building's box. */
export interface BuildingFloor {
  /** Levels above the ground floor (a cellar -1). */
  l: number;
  kind: Uint8Array;
  obj: Uint8Array;
  room: Int16Array;
  /** Its floor's ground tile, and the area label per room (the last: the floor itself). */
  floor: number;
  areas: string[];
}

/** How much thinner dense woods grow than the biome table's density. */
export const TREE_THINNING = 0.85;

/** Lines that are ways through (half-widths, m; roads by class). */
export const WAY_HW: Record<string, number> = { street: 3, road: 2.5, trodden: 0.8 };
/** Hedges and fences have a gap of GAP_M metres every GAP_EVERY metres. */
export const GAP_EVERY = 24, GAP_M = 3;


export const SURFACE: Record<string, string> = { flags: 'floor_flags', boards: 'floor_boards', earth: 'floor_earth' };

export const ITEM_TILE: Record<string, string> = { well: 'well', logs: 'logs' };

export { cap } from '../lang/text';


export function pointInPoly(xy: number[], px: number, py: number): boolean {
  let c = false;
  const m = xy.length / 2;
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const xi = xy[2 * i], yi = xy[2 * i + 1], xj = xy[2 * j], yj = xy[2 * j + 1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export const squaredCache = new WeakMap<LocalItem, { xy: number[]; unturn: (x: number, y: number) => [number, number] }>();

/**
 * A building's footprint turned about its centre so that its longest wall runs along the tile
 * grid: on 1.5 m tiles a slanting wall is a staircase that is hard to walk along and to find the
 * doors in. The floor plan turns with it (`unturn` maps a point back to the plan).
 */
export function squared(it: LocalItem): { xy: number[]; unturn: (x: number, y: number) => [number, number] } {
  const hit = squaredCache.get(it);
  if (hit) return hit;
  const xy = it.xy;
  // The ring repeats its first point at the end.
  const m = xy.length / 2 - (xy[0] === xy[xy.length - 2] && xy[1] === xy[xy.length - 1] ? 1 : 0);
  let cx = 0, cy = 0;
  for (let i = 0; i < m; i++) {
    cx += xy[2 * i] / m;
    cy += xy[2 * i + 1] / m;
  }
  let ux = 1, uy = 0, best = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const dx = xy[2 * j] - xy[2 * i], dy = xy[2 * j + 1] - xy[2 * i + 1], l2 = dx * dx + dy * dy;
    if (l2 > best) {
      best = l2;
      const l = Math.sqrt(l2);
      ux = dx / l;
      uy = dy / l;
    }
  }
  // The turn (c, s) that takes the wall's direction to the nearest axis.
  let c = 1, s = 0, bd = -2;
  for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const dot = ux * ax + uy * ay;
    if (dot > bd) {
      bd = dot;
      c = dot;
      s = ux * ay - uy * ax;
    }
  }
  const out: number[] = [];
  for (let i = 0; i < xy.length; i += 2) {
    const dx = xy[i] - cx, dy = xy[i + 1] - cy;
    out.push(cx + c * dx - s * dy, cy + s * dx + c * dy);
  }
  const r = { xy: out, unturn: (x: number, y: number): [number, number] => [cx + c * (x - cx) + s * (y - cy), cy - s * (x - cx) + c * (y - cy)] };
  squaredCache.set(it, r);
  return r;
}

/** Where segments ab and cd cross, if they do. */
export function segCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): [number, number] | null {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (den === 0) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [ax + rx * t, ay + ry * t] : null;
}

export function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const ex = ax + dx * t - px, ey = ay + dy * t - py;
  return ex * ex + ey * ey;
}

export function pick(list: [string, number][], r: number): string {
  let tot = 0;
  for (const [, w] of list) tot += w;
  let acc = 0;
  for (const [nm, w] of list) {
    acc += w / tot;
    if (r < acc) return nm;
  }
  return list[list.length - 1][0];
}

