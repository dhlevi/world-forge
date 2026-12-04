/**
 * The Underworld on the local map (docs/design/underworld.md, U2): every cavern of the deep laid
 * out under its own place, the tunnels' stopping places, and the ways in from the surface.
 *
 * - **Depth.** The upper deep lies at one level everywhere (`DEEP_Z[0]`), the lower deep far below
 *   it (`DEEP_Z[1]`); a tunnel from the surface climbs from the upper deep toward the land, and a
 *   great shaft falls from the upper deep to the lower.
 * - **A cavern** is its heart (lairs/deep.ts) laid with its middle on the cavern's place, with its
 *   glowing fungus, its numbered places, and its shafts as ways of the deep (up to the surface or
 *   the upper deep, down to the lower).
 * - **A tunnel** has a stopping place every eight kilometres or so: a stretch of passage (dressed
 *   stone on a deep road, rough rock in a natural tunnel) where one stopping on the way is set down.
 * - **Sinkholes and lava tubes** open on the surface as a mouth, a way of the deep.
 *
 * Pure and deterministic, as local/under.ts.
 */
import type { DeepKind, DeepTunnel, Underworld } from '../gen/underworld';
import type { BranchKind, DeepBranch } from '../gen/deep-branches';
import type { LairSite } from '../lairs/base';
import { deepSite } from '../lairs/deep-site';
import { lairMap } from '../lairs/lair';
import type { LairMap } from '../lairs/base';
import { hashString, mulberry32 } from '../gen/rng';
import { G, O, OBJECT_TILES } from './tiles';
import { type DeepWayTile, type PlacedLevel, type Raster, type UnderPlan, caveRaster, glowDeep, place, planDungeon } from './under';
import type { Settlement } from '../gen/settlements';
import { deepCave } from '../towns/deep-towns';
import { DMath } from '../dmath';
import { type Waypoint, waypoints } from '../gen/deep-ways';

/** The levels of the upper and the lower deep. */
export const DEEP_Z: readonly [number, number] = [-120, -320];
/** The level of a tunnel's end at a way in from the surface. */
const ENTRY_Z = -30;
/** Levels a great shaft's stair goes down in a flight (the game's stairs reach 48 levels). */
export const SHAFT_FLIGHT = 40;
/** Kilometres between a tunnel's stopping places (about). */
export const STOP_KM = 8;
const TILE = 1.5;
const OBJECT_TILES_PASS = (o: number) => !!OBJECT_TILES[o]?.pass;

/** How many stretches a tunnel is cut into by its stopping places (its stops are 1 to n - 1). */
export function tunnelParts(t: DeepTunnel): number {
  return Math.max(1, Math.round(t.km / STOP_KM));
}

/** The level a tunnel runs at, a share `f` of the way from its first end (`a`) to its other. */
export function deepLevel(u: Underworld, t: DeepTunnel, f: number): number {
  if (t.b < 0) return Math.round(DEEP_Z[0] + (ENTRY_Z - DEEP_Z[0]) * f);
  if (t.tier === 2) {
    // A great shaft goes down in flights of SHAFT_FLIGHT levels (a stair at each: local/tunnels.ts).
    const za = DEEP_Z[u.nodes[t.a].tier], zb = DEEP_Z[u.nodes[t.b].tier], steps = Math.max(1, Math.round(Math.abs(zb - za) / SHAFT_FLIGHT));
    return za + Math.round(Math.max(0, Math.min(1, f)) * steps) * ((zb - za) / steps);
  }
  return DEEP_Z[t.tier];
}

/** The point a share `f` of the way along a tunnel (from `a`), and its heading there (east and north, a unit). */
export function alongTunnel(t: DeepTunnel, f: number): { lon: number; lat: number; dir: [number, number] } {
  const pts = t.pts, k = Math.max(0.1, DMath.cos((pts[0][1] * Math.PI) / 180));
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = DMath.hypot2((pts[i][0] - pts[i - 1][0]) * k, pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let want = Math.max(0, Math.min(1, f)) * total;
  for (let i = 1; i < pts.length; i++) {
    const d = seg[i - 1];
    if (want <= d || i === pts.length - 1) {
      const q = d > 0 ? Math.min(1, want / d) : 0;
      const ex = (pts[i][0] - pts[i - 1][0]) * k, ny = pts[i][1] - pts[i - 1][1], n = DMath.hypot2(ex, ny) || 1;
      return { lon: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * q, lat: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * q, dir: [ex / n, ny / n] };
    }
    want -= d;
  }
  return { lon: pts[0][0], lat: pts[0][1], dir: [1, 0] };
}

/** A tunnel's name, or what it is and where it runs ("A deep road between X and Y"). */
export function tunnelTitle(u: Underworld, t: DeepTunnel): string {
  const nm = (i: number) => {
    const n = u.nodes[i];
    return n.city ? n.city.en : n.en;
  };
  const other = t.b >= 0 ? nm(t.b) : u.entrances[t.entrance ?? -1]?.en ?? 'the surface';
  if (t.name) return `${t.en ?? t.name}, between ${nm(t.a)} and ${other}`;
  const what = t.tier === 2 ? 'The great shaft' : t.road ? 'A deep road' : t.b < 0 ? 'A tunnel up' : 'A tunnel';
  return `${what} between ${nm(t.a)} and ${other}`;
}

/** The open floor nearest a cavern map's middle (where one coming in by the deep's ways stands). */
function heartOf(dm: LairMap): [number, number] {
  let arr: [number, number] = [dm.W / 2, dm.H / 2];
  for (let rr = 0; rr < Math.max(dm.W, dm.H) && !dm.open(arr); rr += 2) {
    for (let a = 0; a < 16; a++) {
      const p: [number, number] = [dm.W / 2 + DMath.cos((a / 16) * Math.PI * 2) * rr, dm.H / 2 + DMath.sin((a / 16) * Math.PI * 2) * rr];
      if (dm.open(p)) {
        arr = p;
        break;
      }
    }
  }
  return arr;
}

/**
 * A cavern of the deep laid out under its place (tile `at`): its heart's open floor on that tile,
 * at the level of its tier; its shafts are ways of the deep. A cavern with a city in it (`town`,
 * towns/deep-towns.ts) is laid out about the city instead (planDeepTown, planDeepHold).
 */
export function planDeep(u: Underworld, id: number, at: [number, number], town?: Settlement): UnderPlan {
  if (town?.deep) return town.deep.people === 'greydwarf' ? planDeepHold(u, id, at, town) : planDeepTown(u, id, at, town);
  return planCavern(u, id, at);
}

/** How far a deep city's cavern reaches from its middle (tiles). */
export const deepTownReach = (s: Pick<Settlement, 'radiusM'>) => Math.ceil((s.radiusM * 1.12 * 1.17) / TILE) + 4;

/**
 * The cavern of a city of the deep (docs/design/underworld.md, U3): a rough round hall of rock about
 * the city's plan (whose streets and buildings the chunks lay on its floor: local/chunk.ts), its
 * floor bare cave where the plan built nothing, glowing fungus at the foot of its walls, its shafts
 * at its edge, and those coming by the tunnels set down where the first tunnel comes in.
 */
function planDeepTown(u: Underworld, id: number, at: [number, number], s: Settlement): UnderPlan {
  const node = u.nodes[id], site = deepSite(u, id), z = DEEP_Z[node.tier];
  const inCave = deepCave(s);
  const R = deepTownReach(s), w = 2 * R + 1, N = w * w;
  const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1);
  const floor = G('cave_floor'), wall = O('rock_wall');
  const open = new Uint8Array(N);
  // Local metres north are tiles south: a tile (i, j) of the box is at (i - R, -(j - R)) * TILE.
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (inCave([(i - R + 0.5) * TILE, -(j - R + 0.5) * TILE])) open[j * w + i] = 1;
  for (let j = 1; j < w - 1; j++) for (let i = 1; i < w - 1; i++) {
    const q = j * w + i;
    if (open[q]) {
      ground[q] = floor;
      area[q] = 0;
      continue;
    }
    let near = false;
    for (let b = -1; b <= 1 && !near; b++) for (let a = -1; a <= 1 && !near; a++) if (open[(j + b) * w + i + a]) near = true;
    if (near) {
      ground[q] = floor;
      object[q] = wall;
      area[q] = 0;
    }
  }
  const title = s.nameEn ?? s.name ?? site.name;
  const raster: Raster = { w, h: w, ground, object, area, areas: [title] };
  const pl = place(raster, R - 1, R - 1, at[0], at[1], z);
  pl.kind = 'deep';
  glowDeep(pl, site);
  // Where the way meets the wall at an angle (radians, east 0, north up): the last open tile in.
  const edge = (ang: number, back = 2): [number, number] => {
    let last: [number, number] = [R, R];
    for (let r = 0; r < R; r++) {
      const i = Math.round(R + DMath.cos(ang) * r), j = Math.round(R - DMath.sin(ang) * r);
      if (i < 0 || j < 0 || i >= w || j >= w || !open[j * w + i]) break;
      last = [i, j];
    }
    const i = Math.round(last[0] - DMath.cos(ang) * back), j = Math.round(last[1] + DMath.sin(ang) * back);
    return [pl.x0 + i, pl.y0 + j];
  };
  const angleTo = (lon: number, lat: number) => DMath.atan2(lat - node.lat, (lon - node.lon) * Math.max(0.1, DMath.cos((node.lat * Math.PI) / 180)));
  // Set down where the first tunnel comes in (or on the cavern's east side).
  const first = u.tunnels.find((t) => t.a === id || t.b === id);
  const firstAng = first ? (t => {
    const p = t.a === id ? t.pts[Math.min(t.pts.length - 1, 2)] : t.pts[Math.max(0, t.pts.length - 3)];
    return angleTo(p[0], p[1]);
  })(first) : 0;
  const [lx, ly] = edge(firstAng, 4);
  // The shafts: ladders at the wall, up toward the surface or the upper deep, down to the lower.
  const ways: DeepWayTile[] = [];
  const at2 = (x: number, y: number) => (y - pl.y0) * pl.w + (x - pl.x0);
  ([['up', site.deep?.up], ['down', site.deep?.down]] as const).forEach(([dir, to], k) => {
    if (!to) return;
    const [x, y] = edge(firstAng + Math.PI * (k ? 0.75 : -0.75), 3);
    const q = at2(x, y);
    pl.object[q] = O(dir === 'up' ? 'ladder_up' : 'ladder_down');
    if (to.node !== undefined) ways.push({ x, y, z, node: to.node, name: to.name });
    else {
      const e = u.entrances.findIndex((x2) => x2.node === id && x2.lon === to.lon && x2.lat === to.lat);
      if (e >= 0) ways.push({ x, y, z, entrance: e, name: to.name });
    }
  });
  const q = at2(lx, ly);
  if (pl.object[q] && !OBJECT_TILES_PASS(pl.object[q])) pl.object[q] = 0;
  return { id: site.id, kind: 'deep', levels: [pl], surface: [], roof: null, title, deepWays: ways, landing: { x: lx, y: ly, z } };
}

/**
 * A hold of the grey dwarves (docs/design/underworld.md, U3): carved halls laid out as a delve's
 * (local/under.ts): its gate halls, avenue and districts, its deeps a level below; its gate opens
 * on the cavern's heart, beside it to the east.
 */
function planDeepHold(u: Underworld, id: number, at: [number, number], s: Settlement): UnderPlan {
  const cav = planCavern(u, id, at);
  const z = DEEP_Z[u.nodes[id].tier];
  const heart = cav.levels[0];
  // The gate: east of the cavern's heart, past its wall.
  const ent: [number, number] = [heart.x0 + heart.w + 2, at[1]];
  const size = s.population > 12000 ? 'large' : s.population > 5000 ? 'medium' : 'small';
  const hold = planDungeon({ id: `${s.id}-halls`, kind: 'delve', name: s.name ?? 'the hold', en: s.nameEn, seed: s.seed, tags: [size, `pop:${s.population}`], lon: s.lon, lat: s.lat, culture: s.culture ?? 0 },
    ent, true, { lowest: () => z + 3, heightAt: () => (z + 3) * 3 });
  if (!hold) return cav;
  // No way up to the land from its gate (it opens on the cavern): the gate's tile is floor.
  const g0 = hold.levels[0], gk = (ent[1] - g0.y0) * g0.w + (ent[0] - g0.x0);
  if (gk >= 0 && gk < g0.object.length) g0.object[gk] = 0;
  // A passage from the heart, east to the gate.
  const len = ent[0] - at[0] + 3, pw = len + 2, ph = 7;
  const ground = new Uint8Array(pw * ph), object = new Uint8Array(pw * ph), area = new Int16Array(pw * ph).fill(0);
  for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
    const q = j * pw + i;
    ground[q] = G('floor_flags');
    if (j === 0 || j === ph - 1) object[q] = O('wall_stone');
    else if (j === 1 || j === ph - 2) object[q] = i % 6 === 3 ? O('wall_torch') : O('wall_stone');
  }
  const passage = place({ w: pw, h: ph, ground, object, area, areas: [`${s.nameEn ?? s.name}, the gate road`] }, 0, 2, at[0], at[1], z);
  // The hold's levels (and the deeps) in the cavern's plan, with any way it has into the deep.
  return { ...cav, levels: [...cav.levels, passage, ...hold.levels], title: s.nameEn ?? s.name ?? cav.title };
}

/** A cavern of the deep with no city: its heart (lairs/deep.ts) laid on its place. */
function planCavern(u: Underworld, id: number, at: [number, number]): UnderPlan {
  const site = deepSite(u, id), node = u.nodes[id];
  const dm = lairMap(site);
  const heart = heartOf(dm);
  const title = site.en ?? site.name;
  // Its tunnels' mouths are left open (the travel map of the deep goes on from anywhere in it).
  const L: LairMap = { ...dm, gotos: [] };
  const r = caveRaster(L, heart, [], title);
  const [ai, aj] = [Math.floor(heart[0] / TILE), Math.floor(heart[1] / TILE)];
  const z = DEEP_Z[node.tier];
  const pl = place(r, ai, aj, at[0], at[1], z);
  pl.kind = 'deep';
  glowDeep(pl, site);
  const ways: DeepWayTile[] = [];
  for (const l of dm.links) {
    const to = l.dir === 'up' ? site.deep?.up : site.deep?.down;
    if (!to) continue;
    const x = pl.x0 + Math.floor(l.p[0] / TILE) + 1, y = pl.y0 + Math.floor(l.p[1] / TILE) + 1;
    if (to.node !== undefined) ways.push({ x, y, z, node: to.node, name: to.name });
    else {
      const e = u.entrances.findIndex((q) => q.node === id && q.lon === to.lon && q.lat === to.lat);
      if (e >= 0) ways.push({ x, y, z, entrance: e, name: to.name });
    }
  }
  return { id: site.id, kind: 'deep', levels: [pl], surface: [], roof: null, title, deepWays: ways, landing: { x: at[0], y: at[1], z } };
}

/** A tunnel's stopping place's id ("deept12s3": the third stop on the twelfth tunnel). */
export const stopId = (t: number, k: number) => `deept${t}s${k}`;

/**
 * A stopping place on a tunnel (its `k`th of `tunnelParts`), laid at tile `at`: a stretch of the
 * passage some hundred metres long along the tunnel's heading, closed at both ends (the way on is
 * taken by the travel map), dressed stone on a deep road and rough rock in a natural tunnel.
 */
export function planDeepStop(u: Underworld, ti: number, k: number, at: [number, number]): UnderPlan {
  const t = u.tunnels[ti], n = tunnelParts(t), f = k / n;
  const { dir } = alongTunnel(t, f);
  const rnd = mulberry32(hashString(`deepstop#${ti}#${k}`));
  // Its heading on the tiles (y runs south).
  const dx = dir[0], dy = -dir[1];
  const len = 70, half = t.road ? 2.4 : 1.9;
  const ph = rnd() * 6.3, amp = t.road || t.tier === 2 ? 0 : 3 + 3 * rnd();
  // The centre line: along the heading, swinging from side to side in a natural tunnel.
  // (Through the tile one is set down on.)
  const line: [number, number][] = [];
  const swing = (s: number) => amp * DMath.sin(s / 11 + ph) + (t.road ? 0 : 1.2 * DMath.sin(s / 4.3 + ph * 2));
  for (let s = -len / 2; s <= len / 2; s += 1) {
    const off = swing(s) - swing(0);
    line.push([s * dx - off * dy, s * dy + off * dx]);
  }
  // A waypoint at this stop (gen/deep-ways.ts): a chamber off the passage, to one side.
  const way = waypoints(u, ti).find((q) => q.k === k);
  const cr = way ? (way.kind === 'oasis' || way.kind === 'lost' || way.kind === 'camp' ? 9 : 7) : 0;
  const side: [number, number] = [-dy, dx], cd = cr + 3;
  const R = Math.max(Math.ceil(len / 2 + amp + 6), cd + cr + 4), w = 2 * R + 1, N = w * w;
  const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1);
  const floor = G(t.road ? 'floor_flags' : 'cave_floor'), wall = O(t.road ? 'wall_stone' : 'rock_wall');
  const open = new Uint8Array(N);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const x = i - R, y = j - R;
    let best = Infinity;
    for (const p of line) best = Math.min(best, (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y));
    const wid = half + (t.road ? 0 : 0.6 * DMath.sin(x * 0.37 + y * 0.29 + ph));
    if (best <= wid * wid) open[j * w + i] = 1;
    // The waypoint's chamber, and the way into it from the passage.
    if (way) {
      const ex = x - side[0] * cd, ey = y - side[1] * cd;
      const rr = cr + 0.9 * DMath.sin(DMath.atan2(ey, ex) * 3 + ph);
      const along = x * side[0] + y * side[1], across = Math.abs(x * side[1] - y * side[0]);
      if (ex * ex + ey * ey <= rr * rr || (along >= 0 && along <= cd && across <= 1.6)) open[j * w + i] = 2;
    }
  }
  // On a great shaft (U5) the stair runs round its wall: on the open side, the drop into the shaft.
  const shaft = t.tier === 2, drop = O('pit');
  for (let j = 1; j < w - 1; j++) for (let i = 1; i < w - 1; i++) {
    const q = j * w + i;
    if (open[q]) {
      ground[q] = floor;
      area[q] = 0;
      continue;
    }
    let near = false;
    for (let b = -1; b <= 1 && !near; b++) for (let a = -1; a <= 1 && !near; a++) if (open[(j + b) * w + i + a]) near = true;
    if (near) {
      ground[q] = floor;
      // The side of the way it lies on: left of the heading, the shaft's open middle.
      object[q] = shaft && dx * (j - R) - dy * (i - R) > 0 ? drop : wall;
      area[q] = 0;
    }
  }
  if (way) dressWay(way, { w, R, ground, object, area, open, side, cd, cr }, rnd);
  // Loose stones, and now and then glowing fungus, in a natural tunnel; nothing in the middle.
  if (!t.road) for (let q = 0; q < N; q++) {
    if (open[q] !== 1 || Math.abs((q % w) - R) + Math.abs(Math.floor(q / w) - R) < 4) continue;
    const x = rnd();
    if (x < 0.03) object[q] = O('stones');
    else if (x < 0.045 && t.tier !== 2) object[q] = O('glowcap');
  }
  const title = tunnelTitle(u, t);
  const raster: Raster = { w, h: w, ground, object, area, areas: way ? [title, `${title}, ${way.name}`] : [title] };
  const z = deepLevel(u, t, f);
  // The raster's middle (square R - 1) on the tile.
  const pl = place(raster, R - 1, R - 1, at[0], at[1], z);
  pl.kind = 'deep';
  return { id: stopId(ti, k), kind: 'deep', levels: [pl], surface: [], roof: null, title, landing: { x: at[0], y: at[1], z } };
}

/**
 * A waypoint's chamber dressed by its kind: a pool of water in most; mycelium and mushrooms in an
 * oasis or a grove; crystals in a crystal grove; a hermit's bed and fire; a lost city's broken
 * walls and its well; a camp's tents, fire and plunder.
 */
function dressWay(way: Waypoint, r: { w: number; R: number; ground: Uint8Array; object: Uint8Array; area: Int16Array; open: Uint8Array; side: [number, number]; cd: number; cr: number }, rnd: () => number): void {
  const { w, R, ground, object, area, open, side, cd } = r;
  const cx = R + side[0] * cd, cy = R + side[1] * cd;
  const kind = way.kind;
  const floor = G(kind === 'oasis' || kind === 'mushroom' ? 'mycelium' : kind === 'lost' ? 'floor_flags' : kind === 'grotto' ? 'floor_earth' : 'cave_floor');
  const pool = kind === 'pool' ? 3.2 : kind === 'oasis' ? 3.5 : kind === 'lost' ? 0 : 1.6;
  const spots: number[] = [];
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const q = j * w + i;
    if (open[q] !== 2) continue;
    ground[q] = floor;
    area[q] = 1;
    const d = DMath.hypot2(i - cx, j - cy);
    if (d <= pool) ground[q] = G(d <= pool - 1.6 && pool > 2 ? 'water_deep' : 'water_shallow');
    else if (d > pool + 1.2) spots.push(q);
  }
  const put = (name: string, n: number) => {
    for (let t = 0; t < n && spots.length; t++) {
      const q = spots.splice(Math.floor(rnd() * spots.length), 1)[0];
      object[q] = O(name);
    }
  };
  if (kind === 'pool') put('glowcap', 3);
  else if (kind === 'oasis') {
    put('mushroom_giant', 4);
    put('mushrooms', 8);
    put('glowcap', 6);
  } else if (kind === 'mushroom') {
    put('mushroom_giant', 9);
    put('mushrooms', 10);
    put('glowcap', 3);
  } else if (kind === 'crystal') {
    put('ore', 12);
    put('glowcap', 2);
  } else if (kind === 'grotto') {
    put('bedroll', 1);
    put('campfire', 1);
    put('chest', 1);
    put('drying_rack', 1);
  } else if (kind === 'lost') {
    // Its well, at the middle; broken walls and rubble about.
    object[Math.round(cy) * w + Math.round(cx)] = O('well');
    put('ruin_wall', 10);
    put('rubble', 6);
    put('pillar', 2);
  } else if (kind === 'camp') {
    put('tent', 3);
    put('campfire', 1);
    put('crate', 3);
    put('sack', 2);
    put('bedroll', 3);
  }
}

/** A way in from the surface that is not a delve's (a sinkhole, a lava tube): its mouth at tile `at`, a way of the deep. */
export function planDeepEntrance(u: Underworld, e: number, at: [number, number]): UnderPlan | null {
  const x = u.entrances[e];
  if (!x || x.kind === 'delve') return null;
  const node = u.nodes[x.node];
  const what = x.kind === 'vent' ? 'a lava tube into the deep' : 'a sinkhole into the deep';
  return {
    id: `deepe${e}`, kind: 'cave', levels: [], roof: null, title: x.en,
    surface: [{ x: at[0], y: at[1], object: O('cave_mouth'), area: `${x.en}, ${what}` }],
    deepWays: [{ x: at[0], y: at[1], z: null, entrance: e, name: node.city?.en ?? node.en }],
  };
}

// ---- Branches (U9: gen/deep-branches.ts) ---------------------------------------------------------

/** The kind of cavern a branch's place is laid as (lairs/deep.ts), where it is one. */
const BRANCH_CAVE: Partial<Record<BranchKind, DeepKind>> = { crystal: 'cavern', mushroom: 'fungal', shore: 'lake', outpost: 'ruins', den: 'cavern' };

/** Tiles across a maze of passages (cells of MAZE_CELL tiles). */
const MAZE_CELLS = 13, MAZE_CELL = 4;

/** A branch's heading on the tiles (x east, y south): the way the side passage runs from its stop. */
const branchStep = (b: DeepBranch): [number, number] => [b.dir[0], -b.dir[1]];

/**
 * Where a branch's side passage ends (tile), for a place laid about tile `at`: in the middle of a
 * cavern or a dead end's chamber; just inside the wall of a hamlet's hall; at the way into a maze
 * (the passage does not cut through its walls).
 */
export function branchEntry(b: DeepBranch, at: [number, number], hamlet?: Pick<Settlement, 'radiusM'>): [number, number] {
  const [dx, dy] = branchStep(b);
  // (A hamlet's hall is a little rough round its edge: in by a sixth of its breadth.)
  const back = hamlet ? Math.floor((hamlet.radiusM * 1.12 * 0.82) / TILE) : b.kind === 'maze' ? Math.floor((MAZE_CELLS * MAZE_CELL) / 2) + 2 : 0;
  return [Math.round(at[0] - dx * back), Math.round(at[1] - dy * back)];
}

/**
 * The place at the end of a branch (U9), laid about tile `at` at the tunnel's level: a hamlet's hall
 * (a round hall of rock about its plan, which the chunks lay on its floor: local/chunk.ts), a small
 * cavern of its kind (a crystal cave, a mushroom forest, a lake shore, a fallen outpost, a beast's
 * den, strewn with bones), a maze of passages with chambers in it, or a dead end's small chamber.
 * One coming by the travel map of the deep is set down where the side passage comes in.
 */
export function planDeepBranch(u: Underworld, b: DeepBranch, at: [number, number], hamlet?: Settlement): UnderPlan {
  const t = u.tunnels[b.ti], z = DEEP_Z[t.tier === 1 ? 1 : 0];
  const rnd = mulberry32(hashString(`deepbranch#${b.id}`));
  const title = b.kind === 'dead' ? `${tunnelTitle(u, t)}, a side passage` : `${b.name}, ${b.note}`;
  const entry = branchEntry(b, at, hamlet);
  const [dx, dy] = branchStep(b);
  // A hamlet's: a little further in than the passage's end, on the hall's floor; a maze's: at its door.
  const landing = b.kind === 'maze' ? { x: entry[0], y: entry[1], z } : { x: Math.round(entry[0] + dx * 2), y: Math.round(entry[1] + dy * 2), z };
  const site = { id: b.id, kind: 'deep', name: b.name, seed: hashString(`deepsite#${b.id}`), lon: b.lon, lat: b.lat, tags: ['small'], deep: { kind: BRANCH_CAVE[b.kind] ?? 'cavern', tier: t.tier === 1 ? 1 : 0, exits: [] } } as LairSite;
  let pl: PlacedLevel;
  if (hamlet) {
    // The hall, as a city's cavern is laid (planDeepTown), its floor bare where the plan built nothing.
    const inCave = deepCave(hamlet);
    const R = deepTownReach(hamlet), w = 2 * R + 1, N = w * w;
    const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1), open = new Uint8Array(N);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (inCave([(i - R + 0.5) * TILE, -(j - R + 0.5) * TILE])) open[j * w + i] = 1;
    wallRound(w, w, open, ground, object, area, G('cave_floor'), O('rock_wall'));
    pl = place({ w, h: w, ground, object, area, areas: [title] }, R - 1, R - 1, at[0], at[1], z);
  } else if (b.kind === 'maze') pl = place(mazeRaster(rnd, b, title), Math.floor((MAZE_CELLS * MAZE_CELL) / 2), Math.floor((MAZE_CELLS * MAZE_CELL) / 2), at[0], at[1], z);
  else if (b.kind === 'dead') {
    // A small chamber where the passage gives out: loose stones, sometimes a trickle of water or old bones.
    const R = 6, w = 2 * R + 1, N = w * w;
    const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1), open = new Uint8Array(N);
    const rr = 3.2 + 1.6 * rnd();
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (DMath.hypot2(i - R, j - R) <= rr + 0.7 * DMath.sin(DMath.atan2(j - R, i - R) * 3 + rr)) open[j * w + i] = 1;
    wallRound(w, w, open, ground, object, area, G('cave_floor'), O('rock_wall'));
    const what = rnd();
    for (let q = 0; q < N; q++) {
      if (!open[q] || Math.abs((q % w) - R) + Math.abs(Math.floor(q / w) - R) < 2) continue;
      const x = rnd();
      if (what < 0.3 && Math.abs((q % w) - R - 1) + Math.abs(Math.floor(q / w) - R) <= 1) ground[q] = G('water_shallow');
      else if (x < 0.12) object[q] = O('stones');
      else if (what > 0.7 && x < 0.18) object[q] = O('bones');
    }
    pl = place({ w, h: w, ground, object, area, areas: [title] }, R - 1, R - 1, at[0], at[1], z);
  } else {
    // A small cavern of its kind, with its heart on the place.
    const dm = lairMap(site);
    const heart = heartOf(dm);
    const r = caveRaster({ ...dm, gotos: [] }, heart, [], title);
    pl = place(r, Math.floor(heart[0] / TILE), Math.floor(heart[1] / TILE), at[0], at[1], z);
    // A beast's den: bones and filth about its floor.
    if (b.kind === 'den') for (let q = 0; q < pl.ground.length; q++) if (pl.ground[q] && !pl.object[q] && rnd() < 0.025) pl.object[q] = O('bones');
  }
  pl.kind = 'deep';
  if (b.kind !== 'dead') glowDeep(pl, site);
  return { id: b.id, kind: 'deep', levels: [pl], surface: [], roof: null, title, landing: b.kind === 'maze' || hamlet ? landing : { x: at[0], y: at[1], z } };
}

/** Rock walls about the open tiles of a raster (`open`), and floor under both. */
function wallRound(w: number, h: number, open: Uint8Array, ground: Uint8Array, object: Uint8Array, area: Int16Array, floor: number, wall: number): void {
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const q = j * w + i;
    if (open[q]) {
      ground[q] = floor;
      area[q] = 0;
      continue;
    }
    let near = false;
    for (let b = -1; b <= 1 && !near; b++) for (let a = -1; a <= 1 && !near; a++) if (open[(j + b) * w + i + a]) near = true;
    if (near) {
      ground[q] = floor;
      object[q] = wall;
      area[q] = 0;
    }
  }
}

/**
 * A maze of passages (U9): a grid of cells carved as a winding maze from the way in (on the side
 * facing the stop), with a few loops and chambers; its farthest chamber holds what someone left
 * there (a chest, or bones).
 */
function mazeRaster(rnd: () => number, b: DeepBranch, title: string): Raster {
  const C = MAZE_CELLS, S = MAZE_CELL, w = C * S + 3, N = w * w;
  const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1);
  const floor = G('cave_floor'), rock = O('rock_wall');
  // Rock everywhere, then the cells and the ways between them opened.
  for (let q = 0; q < N; q++) {
    ground[q] = floor;
    object[q] = rock;
    area[q] = 0;
  }
  const openTile = (x: number, y: number) => {
    if (x > 0 && y > 0 && x < w - 1 && y < w - 1) object[y * w + x] = 0;
  };
  const cellBox = (cx: number, cy: number, sx = 2, sy = 2) => {
    for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) openTile(2 + cx * S + x, 2 + cy * S + y);
  };
  // The way in: on the edge the passage comes from (the stop lies back along the branch's heading).
  const [dx, dy] = branchStep(b);
  const mid = Math.floor(C / 2);
  const ent: [number, number] = Math.abs(dx) >= Math.abs(dy) ? [dx > 0 ? 0 : C - 1, mid] : [mid, dy > 0 ? 0 : C - 1];
  const seen = new Uint8Array(C * C), depth = new Int32Array(C * C);
  const stack: [number, number][] = [ent];
  seen[ent[1] * C + ent[0]] = 1;
  cellBox(ent[0], ent[1]);
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([ax, ay]) => {
      const nx = cx + ax, ny = cy + ay;
      return nx >= 0 && ny >= 0 && nx < C && ny < C && !seen[ny * C + nx];
    });
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [ax, ay] = next[Math.floor(rnd() * next.length)];
    const nx = cx + ax, ny = cy + ay;
    seen[ny * C + nx] = 1;
    depth[ny * C + nx] = depth[cy * C + cx] + 1;
    cellBox(nx, ny);
    // The way between: the cells' boxes joined.
    cellBox(Math.min(cx, nx), Math.min(cy, ny), ax ? S + 2 : 2, ay ? S + 2 : 2);
    stack.push([nx, ny]);
  }
  // Loops: a few more walls broken between neighbouring cells.
  for (let q = 0; q < C * 2; q++) {
    const cx = Math.floor(rnd() * (C - 1)), cy = Math.floor(rnd() * (C - 1));
    if (rnd() < 0.5) cellBox(cx, cy, S + 2, 2);
    else cellBox(cx, cy, 2, S + 2);
  }
  // Chambers: a few cells opened into rooms; the farthest from the way in holds something.
  let far = 0;
  for (let q = 1; q < C * C; q++) if (depth[q] > depth[far]) far = q;
  const fx = far % C, fy = Math.floor(far / C);
  for (let q = 0; q < 3; q++) {
    const cx = Math.min(C - 2, Math.floor(rnd() * (C - 1))), cy = Math.min(C - 2, Math.floor(rnd() * (C - 1)));
    cellBox(cx, cy, S + 2, S + 2);
  }
  cellBox(Math.min(fx, C - 2), Math.min(fy, C - 2), S + 2, S + 2);
  const kx = 2 + fx * S, ky = 2 + fy * S;
  object[ky * w + kx] = O(rnd() < 0.6 ? 'chest' : 'bones');
  // The way in: through the outer rock to the edge.
  const ex = 2 + ent[0] * S, ey = 2 + ent[1] * S;
  if (Math.abs(dx) >= Math.abs(dy)) for (let x = dx > 0 ? 0 : ex; dx > 0 ? x <= ex : x < w; x++) for (let y = 0; y < 2; y++) openTile(Math.max(1, Math.min(w - 2, x)), ey + y);
  else for (let y = dy > 0 ? 0 : ey; dy > 0 ? y <= ey : y < w; y++) for (let x = 0; x < 2; x++) openTile(ex + x, Math.max(1, Math.min(w - 2, y)));
  // Here and there glowing fungus at the walls and loose stones.
  for (let q = 0; q < N; q++) if (!object[q] && rnd() < 0.02) object[q] = O('stones');
  return { w, h: w, ground, object, area, areas: [title] };
}
