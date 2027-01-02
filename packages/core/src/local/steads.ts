/**
 * Homesteads in the wild (apps/game docs/design/homestead.md, H7; the user's design, 22 December 2026):
 * a family's cabin or hut out in the country, with its byre and pen, its field and garden, its well,
 * woodpile and oven, built of the same buildings the wanderer builds on theirs (the sizes of
 * apps/game rules/homestead.ts: four paces by four, five by five, seven by five; of logs, of stone or of
 * mud brick, on an earth floor).
 *
 * - **Where:** the country is cut into cells of STEAD_CELL tiles, and each may hold one: some hard by a
 *   village or a town, few a morning's walk from it, and hardly ever a lodge in the deep wild (`steadOdds`;
 *   thinned from play, 23 December 2026: they had been everywhere). On level, dry ground, clear of settlements, roads, tracks, lairs and cursed land.
 * - **What:** a farm near the settled lands, a croft farther out, a hunter's or hermit's lodge beyond.
 *
 * `planStead` is pure: the map generator lays the homesteads it finds (local/chunk.ts), and the game lays
 * those of settlers who come to live by the wanderer's own (apps/game game/home/neighbours.ts).
 */
import { DMath } from '../dmath';
import { mulberry32 } from '../gen/rng';
import type { LocalWorld } from './chunk';
import type { Roof, RoofMaterial } from './roofs';
import { G, O } from './tiles';
import type { SurfaceEdit } from './under';

/** Tiles on a side of a cell of the country that may hold one homestead. */
export const STEAD_CELL = 1400;
/** A homestead's ground reaches so far from its middle (tiles). */
export const STEAD_R = 15;
/** The chance that a cell of the country (some two kilometres across) holds one, by how far it is from any settlement's bounds (km). */
export const steadOdds = (km: number): number => (km < 2.5 ? 0.24 : km < 6 ? 0.09 : km < 14 ? 0.035 : km < 30 ? 0.012 : 0.005);
/**
 * The land about a homestead comes down (or up) to it at a walk: from the edge of its ground outward, no tile stands higher above its
 * floor, or lower below it, than so much a tile (m), as far as APRON tiles (from play, 23 December 2026: in rough country one
 * could lie in a pit of rock faces).
 */
export const APRON = 40, APRON_M = 1;
/** And beyond that there must be a dry way on, clear of rock faces, as far as this (tiles), or nobody would have settled there: looked for on a grid of WAY_STEP. */
const WAY_R = 160, WAY_STEP = 8;
/** Closer to a homestead of the wanderer's than this (tiles), none is laid. */
export const STEAD_AVOID = 40;

/** (A cottage is a house on a street, with a garden behind: none stands in the wild.) */
export type SteadKind = 'farm' | 'croft' | 'lodge' | 'cottage';
export type SteadWalls = 'log' | 'stone' | 'adobe';

export interface SteadSite {
  id: string;
  /** Its middle (tile). */
  x: number;
  y: number;
  seed: number;
  kind: SteadKind;
  walls: SteadWalls;
  /** Which way its door looks, where that matters: 1 south, -1 north. */
  face?: 1 | -1;
}

type XY = [number, number];

export interface SteadPlan {
  site: SteadSite;
  /** The height its house and yard stand at (m). */
  floorM: number;
  edits: SurfaceEdit[];
  /** The tiles ("x,y") of the byre, the pen and the field: what a household builds last. */
  later: Set<string>;
  roofs: Roof[];
  /** The house's box and door; where its people sleep, and where they sit. */
  house: { x0: number; y0: number; w: number; h: number; door: XY };
  beds: XY[];
  seats: XY[];
  /** Open ground of the yard, and the tiles of the field and the garden. */
  yard: XY[];
  field: XY[];
  /** The middle of the pen, and what is kept there and about the yard. */
  pen: XY | null;
  beasts: string[];
}

const WALL: Record<SteadWalls, { wall: string; roof: RoofMaterial }> = {
  log: { wall: 'wall_log', roof: 'shingle' }, stone: { wall: 'wall_stone', roof: 'thatch' }, adobe: { wall: 'wall_adobe', roof: 'thatch' },
};

/** What stands in a house of each size, from the inside corner farthest from the door (the door in the middle of the near wall). */
type Piece = [number, number, string];
const INSIDE: Record<'small' | 'middling' | 'large', { w: number; h: number; door: number; things: Piece[] }> = {
  small: { w: 4, h: 4, door: 2, things: [[1, 1, 'bed'], [2, 1, 'hearth'], [1, 2, 'stool']] },
  middling: { w: 5, h: 5, door: 2, things: [[1, 1, 'bed'], [1, 2, 'straw'], [2, 1, 'hearth'], [3, 1, 'chest'], [3, 3, 'table'], [3, 2, 'stool'], [1, 3, 'stool']] },
  large: { w: 7, h: 5, door: 3, things: [[1, 1, 'bed'], [1, 2, 'straw'], [1, 3, 'straw'], [2, 1, 'straw'], [3, 1, 'hearth'], [4, 1, 'shelf'], [5, 1, 'chest'], [5, 3, 'table'], [5, 2, 'stool'], [4, 3, 'stool']] },
};

/** Each kind's ground, about its middle, before it is turned: north is up, the houses' doors to the south. */
const LAY: Record<SteadKind, {
  half: XY; house: ['small' | 'middling' | 'large', number, number]; byre?: [number, number]; pen?: [number, number, number, number]; gate?: XY;
  field?: [number, number, number, number]; garden: [number, number, number, number]; yard: [number, number, number, number]; things: Piece[];
}> = {
  farm: {
    half: [14, 11], house: ['large', -8, -9], byre: [4, -9], pen: [2, -4, 12, 3], gate: [2, 0], field: [-13, 4, 0, 10], garden: [-13, -8, -10, -3], yard: [-8, -4, 0, 1],
    things: [[-1, -2, 'well'], [0, -8, 'woodpile'], [1, -8, 'woodpile'], [0, -6, 'oven'], [-9, 1, 'drying_rack'], [-9, -5, 'barrel']],
  },
  croft: {
    half: [10, 9], house: ['middling', -5, -7], field: [-7, 3, 5, 7], garden: [3, -7, 7, -2], yard: [-6, -2, 1, 1],
    things: [[1, -1, 'well'], [-7, -5, 'woodpile'], [1, -6, 'oven'], [-7, 0, 'drying_rack']],
  },
  lodge: {
    half: [7, 6], house: ['small', -3, -4], garden: [3, -4, 5, -1], yard: [-3, 0, 1, 2],
    things: [[-5, -3, 'woodpile'], [-5, 1, 'drying_rack'], [2, 3, 'fire_out']],
  },
  cottage: {
    half: [4, 7], house: ['middling', -2, -1], garden: [-3, -6, 3, -3], yard: [-3, 4, 3, 5],
    things: [[3, 1, 'woodpile'], [-3, 1, 'barrel']],
  },
};

/** Lays a homestead out, its floors and yard at a height (m); each turned or mirrored by its seed. */
export function planStead(site: SteadSite, floorM: number): SteadPlan {
  const r = mulberry32(site.seed ^ 0x57ead), L = LAY[site.kind], S = WALL[site.walls];
  const mx = r() < 0.5 ? -1 : 1, turned = r() < 0.5 ? -1 : 1, my = site.face ?? turned;
  const at = (x: number, y: number): XY => [site.x + x * mx, site.y + y * my];
  const edits = new Map<string, SurfaceEdit>();
  const set = (x: number, y: number, e: Omit<SurfaceEdit, 'x' | 'y'>) => {
    const [tx, ty] = at(x, y), k = `${tx},${ty}`;
    edits.set(k, { ...(edits.get(k) ?? { x: tx, y: ty }), ...e });
  };
  const each = (b: [number, number, number, number], fn: (x: number, y: number) => void) => {
    for (let y = b[1]; y <= b[3]; y++) for (let x = b[0]; x <= b[2]; x++) fn(x, y);
  };
  // The ground cleared: its trees felled (a stump left here and there at the edge), the land about left as it lies.
  for (let y = -L.half[1]; y <= L.half[1]; y++) for (let x = -L.half[0]; x <= L.half[0]; x++) {
    const edge = Math.max(Math.abs(x) / L.half[0], Math.abs(y) / L.half[1]) > 0.85;
    // (Corners rounded off.)
    const ex = x / L.half[0], ey = y / L.half[1];
    if (ex * ex + ey * ey > 1.62) continue;
    set(x, y, { object: edge && r() < 0.07 ? O('stump') : 0, elevM: floorM });
  }
  each(L.yard, (x, y) => set(x, y, { ground: G('yard') }));
  const later = new Set<string>(), last = (b?: [number, number, number, number]) => b && each(b, (x, y) => later.add(at(x, y).join()));
  last(L.field);
  last(L.pen);
  if (L.byre) last([L.byre[0], L.byre[1], L.byre[0] + 4, L.byre[1] + 4]);
  const field: XY[] = [];
  if (L.field) each(L.field, (x, y) => {
    set(x, y, { ground: G('field'), object: r() < 0.93 ? O('crops') : 0 });
    field.push(at(x, y));
  });
  each(L.garden, (x, y) => {
    set(x, y, { ground: G('garden_bed'), object: r() < 0.5 ? O('crops') : 0 });
    field.push(at(x, y));
  });
  const roofs: Roof[] = [], beds: XY[] = [], seats: XY[] = [];
  const box = (x0: number, y0: number, w: number, h: number): { x0: number; y0: number; w: number; h: number } => {
    const [a, b] = at(x0, y0), [c, d] = at(x0 + w - 1, y0 + h - 1);
    return { x0: Math.min(a, c), y0: Math.min(b, d), w, h };
  };
  const build = (id: string, x0: number, y0: number, w: number, h: number, door: number, area: string, things: Piece[], roof: RoofMaterial): XY => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const wall = !x || !y || x === w - 1 || y === h - 1, isDoor = y === h - 1 && x === door;
      set(x0 + x, y0 + y, { object: isDoor ? O('door') : wall ? O(S.wall) : 0, area, ...(wall && !isDoor ? {} : { ground: G('floor_earth') }) });
    }
    for (const [x, y, name] of things) set(x0 + x, y0 + y, { object: O(name) });
    const b = box(x0, y0, w, h);
    roofs.push({ id, ...b, cover: new Uint8Array(w * h).fill(1), floorM, heightM: floorM + 4, storeys: 1, shape: 'gable', material: roof, ridge: w >= h ? 'ew' : 'ns' });
    return at(x0 + door, y0 + h - 1);
  };
  const [size, hx, hy] = L.house, I = INSIDE[size];
  const door = build(site.id, hx, hy, I.w, I.h, I.door, site.kind === 'lodge' ? 'a lodge' : 'a farmhouse', I.things, S.roof);
  for (const [x, y, name] of I.things) {
    if (name === 'bed' || name === 'straw') beds.push(at(hx + x, hy + y));
    else if (name === 'stool') seats.push(at(hx + x, hy + y));
  }
  // The floor before the door, for one more to sit about.
  seats.push(at(hx + I.door, hy + I.h - 2));
  const beasts: string[] = [];
  let pen: XY | null = null;
  if (L.byre) build(`${site.id}:byre`, L.byre[0], L.byre[1], 5, 5, 2, 'a byre', [[1, 1, 'straw'], [3, 1, 'straw'], [3, 3, 'straw']], 'thatch');
  if (L.pen) {
    const [a, b, c, d] = L.pen;
    // (The byre's wall is the pen's north side, its door opening into it.)
    each(L.pen, (x, y) => {
      const byre = L.byre && x >= L.byre[0] && x < L.byre[0] + 5 && y === b;
      if ((x === a || x === c || y === b || y === d) && !byre) set(x, y, { object: L.gate && x === L.gate[0] && y === L.gate[1] ? O('gate') : O('fence') });
      else set(x, y, { object: 0 });
    });
    pen = at(Math.round((a + c) / 2), Math.round((b + d) / 2));
    beasts.push(['cattle', 'sheep', 'goat'][Math.floor(r() * 3)]);
  }
  if (site.kind !== 'lodge') beasts.push('hen');
  if (r() < 0.5) beasts.push('dog');
  for (const [x, y, name] of L.things) set(x, y, { object: O(name) });
  // The way in from the country: a worn path from the yard to the edge.
  for (let x = L.yard[0] - 1; x >= -L.half[0]; x--) {
    const y = L.yard[3];
    if (!edits.get(at(x, y).join())?.object) set(x, y, { ground: G('path') });
  }
  const yard: XY[] = [];
  each(L.yard, (x, y) => {
    if (!edits.get(at(x, y).join())?.object) yard.push(at(x, y));
  });
  return { site, floorM, edits: [...edits.values()], later, roofs, house: { ...box(hx, hy, I.w, I.h), door }, beds, seats, yard, field, pen, beasts };
}

/** The homesteads of the world's country, found cell by cell and laid out once each. */
export class Steads {
  private sites = new Map<string, SteadSite | null>();
  private plans = new Map<string, SteadPlan>();
  /** The wanderer's own homesteads (tiles), which none may stand by: set by the game as it begins. */
  private avoid: XY[] = [];

  constructor(private readonly lw: LocalWorld) {}

  /** The wanderer's homesteads, on loading a game: homesteads of the wild that would stand on them are not laid. */
  setAvoid(at: XY[]): void {
    this.avoid = at;
    this.sites.clear();
    this.plans.clear();
  }

  /** The homestead of a cell, if it holds one. */
  siteIn(cx: number, cy: number): SteadSite | null {
    const k = `${cx},${cy}`, had = this.sites.get(k);
    if (had !== undefined) return had;
    if (this.sites.size > 5000) this.sites.clear();
    const s = this.find(cx, cy);
    this.sites.set(k, s);
    return s;
  }

  private find(cx: number, cy: number): SteadSite | null {
    const lw = this.lw, seed = (lw.seedOf('steads') ^ Math.imul(cx, 0x27d4eb2d) ^ Math.imul(cy, 0x165667b1)) >>> 0, r = mulberry32(seed);
    const roll = r();
    if (roll >= steadOdds(0)) return null;
    for (let n = 0; n < 7; n++) {
      const x = Math.floor((cx + 0.05 + 0.9 * r()) * STEAD_CELL), y = Math.floor((cy + 0.05 + 0.9 * r()) * STEAD_CELL);
      const [mx, my] = lw.tileCentre(x, y);
      // How far to the nearest settlement's bounds (km).
      let km = Infinity;
      for (const s of lw.sitesNear(mx, my, mx, my, 30000)) {
        if (s.deep || s.abandoned) continue;
        const c = lw.frame.fromLL(s.lon, s.lat);
        km = Math.min(km, (DMath.hypot2(c[0] - mx, c[1] - my) - s.radiusM) / 1000);
      }
      if (km < 0.4 || roll >= steadOdds(km) * (lw.world.raster.density ?? 1)) continue;
      if (this.avoid.some(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y)) < STEAD_AVOID)) continue;
      const walls = this.ground(x, y, r());
      if (!walls || !this.wayOut(x, y)) continue;
      return { id: `stead:${cx}:${cy}`, x, y, seed, kind: km < 8 ? (r() < 0.6 ? 'farm' : 'croft') : km < 20 ? (r() < 0.75 ? 'croft' : 'lodge') : 'lodge', walls };
    }
    return null;
  }

  /** Whether one can walk away from a spot: over dry ground with no rock faces about it, WAY_R tiles off (from play, 23 December 2026). */
  private wayOut(x: number, y: number): boolean {
    const lw = this.lw, sp = lw.towns.sampler, n = Math.ceil(WAY_R / WAY_STEP), W = 2 * n + 1, seen = new Uint8Array(W * W), at: XY[] = [[0, 0]];
    seen[n * W + n] = 1;
    while (at.length) {
      const [i, j] = at.pop()!;
      if (Math.max(Math.abs(i), Math.abs(j)) === n) return true;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj, k = (b + n) * W + a + n;
        if (seen[k]) continue;
        seen[k] = 1;
        const tx = x + a * WAY_STEP, ty = y + b * WAY_STEP, ll = lw.tileLL(tx, ty);
        // (The land graded to it, `APRON`, has no rock faces.)
        if (DMath.hypot2(tx - x, ty - y) > STEAD_R + APRON - 4 && lw.craggy(tx, ty, ll)) continue;
        if (sp.isWater(ll[0], ll[1], sp.height(ll[0], ll[1], 0.004))) continue;
        const rb = sp.riverBank(ll[0], ll[1], 40);
        if (rb && rb.bankM < 7) continue;
        at.push([a, b]);
      }
    }
    return false;
  }

  /** What a house would be built of on a spot, or null where none can stand: wet, steep, barren, on a road or by a lair. */
  private ground(x: number, y: number, pick: number): SteadWalls | null {
    const lw = this.lw, sp = lw.towns.sampler, R = STEAD_R;
    let lo = Infinity, hi = -Infinity;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const ll = lw.tileLL(x + (i * R) / 2, y + (j * R) / 2), h = sp.height(ll[0], ll[1], 0.004);
      if (h < 2 || sp.isWater(ll[0], ll[1], h)) return null;
      const b = sp.riverBank(ll[0], ll[1], 60);
      if (b && b.bankM < 8) return null;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      if (hi - lo > 2.4) return null;
    }
    const [lon, lat] = lw.tileLL(x, y);
    if (lw.roadNear(lon, lat, 40)) return null;
    const mLon = 111320 * DMath.cos((lat * Math.PI) / 180), far = (a: number, b: number) => DMath.hypot2((a - lon) * mLon, (b - lat) * 110540);
    for (let by = Math.floor(lat - 0.01); by <= Math.floor(lat + 0.01); by++) for (let bx = Math.floor(lon - 0.01); bx <= Math.floor(lon + 0.01); bx++) {
      const blk = lw.towns.blockAt(bx, by);
      if (blk.lairs.some((l) => far(l.lon, l.lat) < 260) || blk.dungeons.some((d) => far(d.lon, d.lat) < 260)) return null;
      for (const t of blk.tracks) {
        const c = t.geometry.coordinates;
        for (let i = 1; i < c.length; i++) {
          const ax = (c[i - 1][0] - lon) * mLon, ay = (c[i - 1][1] - lat) * 110540, dx = (c[i][0] - c[i - 1][0]) * mLon, dy = (c[i][1] - c[i - 1][1]) * 110540;
          const L2 = dx * dx + dy * dy, t0 = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
          if (DMath.hypot2(ax + t0 * dx, ay + t0 * dy) < 40) return null;
        }
      }
    }
    return lw.steadWalls(lon, lat, hi, pick);
  }

  /** The homesteads within reach of a box of tiles (their ground, and `over` tiles about it), laid out. */
  near(x0: number, y0: number, x1: number, y1: number, over = 1): SteadPlan[] {
    const out: SteadPlan[] = [], R = STEAD_R + over;
    for (let cy = Math.floor((y0 - R) / STEAD_CELL); cy <= Math.floor((y1 + R) / STEAD_CELL); cy++) for (let cx = Math.floor((x0 - R) / STEAD_CELL); cx <= Math.floor((x1 + R) / STEAD_CELL); cx++) {
      const s = this.siteIn(cx, cy);
      if (!s || s.x + R < x0 || s.x - R > x1 || s.y + R < y0 || s.y - R > y1) continue;
      let p = this.plans.get(s.id);
      if (!p) {
        const ll = this.lw.tileLL(s.x, s.y);
        p = planStead(s, Math.round(this.lw.towns.sampler.height(ll[0], ll[1], 0.004)));
        this.plans.set(s.id, p);
      }
      out.push(p);
    }
    return out;
  }
}
