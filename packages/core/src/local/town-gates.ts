/**
 * The gates of a settlement's walls on the local map (docs/backlog.md, N64): where a way really goes through a wall. A gate is
 *
 * - a gap left between two runs of wall for a road or a street (the plans leave one at each of the town's gates), or
 * - a road, a street or a path that crosses a wall from one side to the other.
 *
 * A street that runs along under a wall, on its line or wavering over it, has none: the wall is whole there. (Till the local map's version 38
 * every tile of wall that lay on such a street was an open gate, and in most cities that was half the wall.)
 *
 * And a postern, a small gate, wherever a long stretch of wall without one has houses near it on both sides: the folk of a quay or a suburb under
 * the wall are not to walk half round the city to its market.
 */
import { DMath } from '../dmath';
import { CHUNK, pointInPoly, segCross, segDist2, TILE_M, WAY_HW, ROAD_W, type LocalItem } from './chunk-shared';
import { G, GROUND_TILES, O, OBJECT_TILES } from './tiles';

export interface TownGate {
  /** The middle of it, and the way the wall runs there (local metres; a unit vector). */
  x: number;
  y: number;
  ux: number;
  uy: number;
  /** Half the width of the opening, and of the stretch of wall that has to be made good about it (a gap in the plan's wall; 0 for none). */
  half: number;
  gap: number;
  /** How thick the wall is; and whether it is a palisade. */
  w: number;
  wood: boolean;
  /** A small gate for those who live by the wall, not one of the town's own. */
  postern?: true;
}
/** How far a way must come clear of the wall on each side to have gone through it, within so many metres of the way. */
const CLEAR = 1.5, REACH = 16;
/** The widest gap in a wall that is a gate. */
const GAP = 24;
/** Posterns: no gate within this far; houses on both sides within this far; and clear of houses, water and towers so far. */
const POSTERN = 120, FOLK = 45, OPEN = 5;

type XY = [number, number];
interface Run { xy: number[]; w: number; wood: boolean }
interface Way { xy: number[]; hw: number }

const near = (r: Run, p: XY): number => {
  let d = Infinity;
  for (let i = 0; i + 3 < r.xy.length; i += 2) d = Math.min(d, segDist2(p[0], p[1], r.xy[i], r.xy[i + 1], r.xy[i + 2], r.xy[i + 3]));
  return Math.sqrt(d);
};

/** Whether a way that meets a wall at `at` (on its leg `leg`) is clear of it on both sides within reach: gone through. */
function through(way: Way, leg: number, at: XY, r: Run, nx: number, ny: number): boolean {
  let one = 0, other = 0;
  for (const dir of [-1, 1]) {
    let from = at, gone = 0;
    for (let i = dir < 0 ? leg : leg + 2; i >= 0 && i + 1 < way.xy.length && gone < REACH; i += 2 * dir) {
      const to: XY = [way.xy[i], way.xy[i + 1]], d = DMath.hypot2(to[0] - from[0], to[1] - from[1]), n = Math.max(1, Math.ceil(d / 2));
      for (let k = 1; k <= n && gone + (d * k) / n <= REACH; k++) {
        const p: XY = [from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n];
        if (near(r, p) < r.w / 2 + CLEAR) continue;
        const side = Math.sign((p[0] - at[0]) * nx + (p[1] - at[1]) * ny);
        if (dir < 0) one ||= side;
        else other ||= side;
      }
      gone += d;
      from = to;
    }
  }
  return one * other < 0;
}

/** The posterns of a town's walls: `out` has its other gates, and takes them. */
function posterns(items: readonly LocalItem[], runs: readonly Run[], wet: (x: number, y: number) => boolean, out: TownGate[]): void {
  // Its houses and towers, by squares of the ground.
  const CELL = 32, cells = new Map<string, LocalItem[]>();
  for (const it of items) {
    if (it.kind !== 'building' && it.kind !== 'tower') continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < it.xy.length; i += 2) {
      x0 = Math.min(x0, it.xy[i]); x1 = Math.max(x1, it.xy[i]); y0 = Math.min(y0, it.xy[i + 1]); y1 = Math.max(y1, it.xy[i + 1]);
    }
    for (let cx = Math.floor((x0 - 8) / CELL); cx <= Math.floor((x1 + 8) / CELL); cx++) for (let cy = Math.floor((y0 - 8) / CELL); cy <= Math.floor((y1 + 8) / CELL); cy++) {
      const k = `${cx},${cy}`, l = cells.get(k);
      if (l) l.push(it);
      else cells.set(k, [it]);
    }
  }
  const at = (x: number, y: number): LocalItem[] => cells.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? [];
  /** Whether a spot is a house's, or so near one that the way would be tight. */
  const taken = (x: number, y: number): boolean => at(x, y).some((it) => {
    if (it.kind === 'tower') return DMath.hypot2(it.xy[0] - x, it.xy[1] - y) < 7;
    if (pointInPoly(it.xy, x, y)) return true;
    for (let i = 0; i < it.xy.length; i += 2) {
      const j = (i + 2) % it.xy.length;
      if (segDist2(x, y, it.xy[i], it.xy[i + 1], it.xy[j], it.xy[j + 1]) < 4) return true;
    }
    return false;
  });
  for (const r of runs) for (let i = 0; i + 3 < r.xy.length; i += 2) {
    const d = DMath.hypot2(r.xy[i + 2] - r.xy[i], r.xy[i + 3] - r.xy[i + 1]);
    if (d < 12) continue;
    const ux = (r.xy[i + 2] - r.xy[i]) / d, uy = (r.xy[i + 3] - r.xy[i + 1]) / d;
    for (let t = 6; t <= d - 6; t += 3) {
      const x = r.xy[i] + ux * t, y = r.xy[i + 1] + uy * t;
      if (out.some((g) => DMath.hypot2(g.x - x, g.y - y) < POSTERN)) continue;
      const good = [-1, 1].every((side) => {
        const nx = -uy * side, ny = ux * side, edge = r.w / 2;
        for (const q of [edge + 1, edge + OPEN / 2, edge + OPEN]) if (taken(x + nx * q, y + ny * q) || wet(x + nx * q, y + ny * q)) return false;
        for (let q = OPEN; q <= FOLK; q += 6) for (const s of [-12, 0, 12]) {
          const px = x + nx * (edge + q) + ux * s, py = y + ny * (edge + q) + uy * s;
          if (at(px, py).some((it) => it.kind === 'building' && pointInPoly(it.xy, px, py))) return true;
        }
        return false;
      });
      if (good) out.push({ x, y, ux, uy, half: 1.2, gap: 0, w: r.w, wood: r.wood, postern: true });
    }
  }
}

/** Every gate of a settlement's walls. `wet`: whether a spot of the ground (local metres) is water. */
export function gatesIn(items: readonly LocalItem[], village: boolean, wet: (x: number, y: number) => boolean): TownGate[] {
  const runs: Run[] = [], ways: Way[] = [], out: TownGate[] = [];
  for (const it of items) {
    if (it.type !== 'LineString' || it.xy.length < 4) continue;
    if (it.kind === 'wall') {
      const w = Number(it.p.w ?? 2);
      runs.push({ xy: it.xy, w, wood: village && w < 2 });
    } else if (WAY_HW[it.kind]) ways.push({ xy: it.xy, hw: it.kind === 'road' ? (ROAD_W[String(it.p.cls ?? '')] ?? 3.5) / 2 : WAY_HW[it.kind] });
  }
  if (!runs.length) return out;
  const add = (g: TownGate): void => {
    const same = out.find((o) => DMath.hypot2(o.x - g.x, o.y - g.y) < o.half + g.half + 3);
    if (!same) out.push(g);
    else if (!same.gap && g.half > same.half) same.half = g.half;
  };
  // The gaps left for them.
  const ends = runs.flatMap((r) => [{ x: r.xy[0], y: r.xy[1], r }, { x: r.xy[r.xy.length - 2], y: r.xy[r.xy.length - 1], r }]);
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const a = ends[i], b = ends[j], d = DMath.hypot2(b.x - a.x, b.y - a.y);
    if (d < 2 || d > GAP) continue;
    const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    let hw = 0, at: XY | null = null;
    for (const v of ways) for (let k = 0; k + 3 < v.xy.length; k += 2) {
      const q = segCross(a.x, a.y, b.x, b.y, v.xy[k], v.xy[k + 1], v.xy[k + 2], v.xy[k + 3]);
      if (!q && Math.sqrt(segDist2(mx, my, v.xy[k], v.xy[k + 1], v.xy[k + 2], v.xy[k + 3])) >= Math.min(4, d / 2)) continue;
      if (v.hw > hw) hw = v.hw;
      if (q && !at) at = q;
    }
    if (!hw) continue;
    const half = Math.max(1.6, Math.min(d / 2, hw + 0.4)), t = at ? Math.max(half - d / 2, Math.min(d / 2 - half, (at[0] - mx) * ux + (at[1] - my) * uy)) : 0;
    add({ x: mx + ux * t, y: my + uy * t, ux, uy, half, gap: d / 2 + Math.abs(t), w: Math.max(a.r.w, b.r.w), wood: a.r.wood && b.r.wood });
  }
  // The ways that go through with no gap left.
  for (const r of runs) for (let i = 0; i + 3 < r.xy.length; i += 2) {
    const ax = r.xy[i], ay = r.xy[i + 1], bx = r.xy[i + 2], by = r.xy[i + 3], d = DMath.hypot2(bx - ax, by - ay);
    if (!d) continue;
    const ux = (bx - ax) / d, uy = (by - ay) / d;
    for (const v of ways) for (let k = 0; k + 3 < v.xy.length; k += 2) {
      const q = segCross(ax, ay, bx, by, v.xy[k], v.xy[k + 1], v.xy[k + 2], v.xy[k + 3]);
      if (!q || !through(v, k, q, r, -uy, ux)) continue;
      const vx = v.xy[k + 2] - v.xy[k], vy = v.xy[k + 3] - v.xy[k + 1], sin = Math.abs(ux * vy - uy * vx) / (DMath.hypot2(vx, vy) || 1);
      add({ x: q[0], y: q[1], ux, uy, half: Math.max(1.1, Math.min(v.hw * 2, v.hw / Math.max(0.5, sin)) + 0.3), gap: 0, w: r.w, wood: r.wood });
    }
  }
  posterns(items, runs, wet, out);
  return out;
}

type GatePart = 'leaf' | 'passage' | 'tower' | 'wall';
/** What a tile is of a gate, if anything: its leaves, the passage through the wall before and behind them, a tower beside it, or wall made good. */
function gatePart(g: TownGate, tx: number, ty: number): GatePart | null {
  const dx = (tx + 0.5) * TILE_M - g.x, dy = -(ty + 0.5) * TILE_M - g.y, along = Math.abs(dx * g.ux + dy * g.uy), off = Math.abs(dy * g.ux - dx * g.uy);
  const step = (TILE_M / 2) * (Math.abs(g.ux) + Math.abs(g.uy));
  if (along <= g.half) return off <= step ? 'leaf' : off <= g.w / 2 + 1.6 ? 'passage' : null;
  if (along <= g.half + (g.wood ? 1.2 : g.postern ? 1.6 : 2.6)) return off <= g.w / 2 + (g.wood ? 0.2 : 0.9) ? 'tower' : null;
  return along <= g.gap + 1 && off <= Math.max(1.07, g.w / 2) ? 'wall' : null;
}

/** How far from its middle a gate reaches, in tiles. */
const reach = (g: TownGate): number => Math.ceil((Math.max(g.half + 2.6, g.gap + 1) + g.w + 2) / TILE_M);

/** The walls and wall towers of a plan as rings in tile units, and the tiles where one walks through them at their gates (for local/pockets.ts). */
export function wallRings(items: readonly LocalItem[], gates: readonly TownGate[]): { rings: [number, number][][]; open: [number, number][] } {
  const rings: [number, number][][] = [], open: [number, number][] = [];
  const ring = (pts: XY[]): void => void rings.push(pts.map(([x, y]) => [x / TILE_M, -y / TILE_M]));
  for (const it of items) {
    if (it.kind === 'tower') {
      const r = Number(it.p.r ?? 3), [x, y] = it.xy, c = r * 0.7;
      ring([[x + r, y], [x + c, y + c], [x, y + r], [x - c, y + c], [x - r, y], [x - c, y - c], [x, y - r], [x + c, y - c]]);
    } else if (it.kind === 'wall') {
      const h = Math.max(2.2, Number(it.p.w ?? 2)) / 2;
      for (let i = 0; i + 3 < it.xy.length; i += 2) {
        const [ax, ay, bx, by] = it.xy.slice(i, i + 4), d = DMath.hypot2(bx - ax, by - ay) || 1, ux = ((bx - ax) / d) * h, uy = ((by - ay) / d) * h;
        ring([[ax - ux - uy, ay - uy + ux], [bx + ux - uy, by + uy + ux], [bx + ux + uy, by + uy - ux], [ax - ux + uy, ay - uy - ux]]);
      }
    }
  }
  for (const g of gates) {
    const r = reach(g), gx = Math.floor(g.x / TILE_M), gy = Math.floor(-g.y / TILE_M);
    for (let y = gy - r; y <= gy + r; y++) for (let x = gx - r; x <= gx + r; x++) {
      const part = gatePart(g, x, y);
      if (part === 'leaf' || part === 'passage') open.push([x, y]);
    }
  }
  return { rings, open };
}

/** Whether a tile is the middle of one of the two towers at a gate, where its fire burns. */
const lampAt = (g: TownGate, tx: number, ty: number): boolean => [-1, 1].some((side) => {
  const q = side * (g.half + (g.postern ? 0.9 : 1.4));
  return Math.floor((g.x + g.ux * q) / TILE_M) === tx && Math.floor(-(g.y + g.uy * q) / TILE_M) === ty;
});

const WALLS = new Set(['town_wall', 'tower', 'palisade', 'gate_tower']);
/** Lays gates into a chunk (its first tile at tx0, ty0) over the wall: the leaves across the way, the wall on either side, and a tower at each hand with a fire on it. */
export function layGates(gates: readonly TownGate[], tx0: number, ty0: number, ground: Uint8Array | Uint16Array, object: Uint8Array | Uint16Array, laid: (k: number) => void, inside: (k: number) => boolean = () => true): void {
  const bridge = G('bridge');
  for (const g of gates) {
    const r = reach(g), gx = Math.floor(g.x / TILE_M) - tx0, gy = Math.floor(-g.y / TILE_M) - ty0;
    for (let y = Math.max(0, gy - r); y <= Math.min(CHUNK - 1, gy + r); y++) for (let x = Math.max(0, gx - r); x <= Math.min(CHUNK - 1, gx + r); x++) {
      const part = gatePart(g, tx0 + x, ty0 + y), k = y * CHUNK + x;
      if (!part || !inside(k) || GROUND_TILES[ground[k]].water !== undefined) continue;
      const on = OBJECT_TILES[object[k]].name, over = ground[k] === bridge;
      if (part === 'leaf' || (part === 'passage' && WALLS.has(on))) {
        if (!over) ground[k] = G(g.wood ? 'road' : 'flagstones');
        object[k] = part === 'leaf' ? O('gate_open') : 0;
      } else if (part === 'passage') {
        // (Before the wall, only what would close the way is cleared.)
        if (object[k] && !OBJECT_TILES[object[k]].pass) object[k] = 0;
      } else if (over || on === 'gate_open') continue;
      else object[k] = O(g.wood ? 'palisade' : part === 'wall' ? 'town_wall' : lampAt(g, tx0 + x, ty0 + y) ? 'gate_tower' : 'tower');
      laid(k);
    }
  }
}
