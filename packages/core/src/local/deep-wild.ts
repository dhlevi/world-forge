/**
 * The wild deep about its caverns (docs/design/underworld.md, U10): each cavern of the Underworld
 * is not only its heart (local/deep.ts) but kilometres of wild ground about it at its level, laid
 * chunk by chunk as the land is: rock masses and pillars about open floor, and the ground of its
 * kind.
 *
 * - **A great cavern:** rough floor among rock and stalagmites, still pools, and here and there a
 *   field of crystals. Some (a third) are **warrens**: a maze of winding passages and small rooms.
 * - **A fungal forest:** mycelium underfoot, stands of giant mushrooms, caps and glowing fungus.
 * - **A lake:** dark water in the middle with islands, shallows and sandy shores about it.
 * - **A sunless sea:** water out to near its walls, islands, a shore of sand and boulders.
 * - **A burning rift:** cooled lava underfoot, ribbons of molten lava with a crust beside them,
 *   fumaroles.
 * - **Ruins:** the broken walls of a fallen city's streets, rubble, pillars, the odd statue.
 * - **A chasm or an abyss:** cracks across the floor (an abyss's great pit in the middle).
 * - **A dwarven hall:** dressed floors and rows of pillars.
 *
 * The old ways through are kept as **trails**: along each tunnel's line across the cavern the floor
 * is open (shoals across water, a bridge over a crack), so the cavern can always be crossed by its
 * ways; the rest is found. A city's plan, a cavern's heart and anything else laid before are left
 * as they are (the wild is laid only where nothing is).
 *
 * Pure and deterministic, as local/under.ts.
 */
import type { DeepKind, Underworld } from '../gen/underworld';
import { G, O } from './tiles';
import type { TunnelLine } from './tunnels';
import { DMath } from '../dmath';

const CHUNK = 64;
const TILE = 1.5;

export interface WildCave {
  node: number;
  z: number;
  kind: DeepKind;
  /** Its middle (tile) and reach (tiles). */
  x: number;
  y: number;
  R: number;
  seed: number;
  /** A great cavern laid as a maze of passages. */
  warren: boolean;
  title: string;
  /** The lines of its tunnels (its trails across it). */
  lines: TunnelLine[];
  /** A city's cavern. */
  city: boolean;
}

/** How far a cavern's wild ground reaches from its middle (metres), by its size on the travel map (`r`, km). */
export const wildReachM = (kind: DeepKind, r: number): number => (kind === 'sea' ? Math.min(2200, 600 + r * 7) : Math.min(1800, 500 + r * 12));

/** The wild ground of every cavern, with its tunnels' lines. */
export function wildCaves(u: Underworld, tileAt: (lon: number, lat: number) => [number, number], lines: Map<number, TunnelLine>): WildCave[] {
  return u.nodes.map((n) => {
    const [x, y] = tileAt(n.lon, n.lat);
    const ls: TunnelLine[] = [];
    u.tunnels.forEach((t, ti) => {
      if ((t.a === n.id || t.b === n.id) && lines.has(ti)) ls.push(lines.get(ti)!);
    });
    return {
      node: n.id, z: n.tier === 1 ? -320 : -120, kind: n.kind, x, y, R: Math.round(wildReachM(n.kind, n.r) / TILE), seed: n.seed,
      warren: (n.kind === 'cavern' && n.seed % 3 === 0) || (n.kind === 'chasm' && n.seed % 4 === 0), title: n.city?.en ?? n.en, lines: ls, city: !!n.city,
    };
  });
}

/** Whether a cavern's wild ground may reach into the chunk (cx, cy). */
export const wildNear = (c: WildCave, cx: number, cy: number): boolean => {
  const r = c.R * 1.2 + 2;
  return c.x + r >= cx * CHUNK && c.x - r < (cx + 1) * CHUNK && c.y + r >= cy * CHUNK && c.y - r < (cy + 1) * CHUNK;
};

function th(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth2(x: number, y: number, key: number): number {
  const i = Math.floor(x), j = Math.floor(y), qx = x - i, qy = y - j, ex = qx * qx * (3 - 2 * qx), ey = qy * qy * (3 - 2 * qy);
  const a = th(i, j, key), b = th(i + 1, j, key), c = th(i, j + 1, key), d = th(i + 1, j + 1, key);
  return (a + (b - a) * ex) * (1 - ey) + (c + (d - c) * ex) * ey;
}

/** Three octaves of smooth noise (about 0 to 1, most near a half). */
function fbm(x: number, y: number, key: number): number {
  return (smooth2(x, y, key) * 4 + smooth2(x * 2.1, y * 2.1, key + 1) * 2 + smooth2(x * 4.3, y * 4.3, key + 2)) / 7;
}

/** The share of the way to the edge of a cavern's wild ground (1 at its rough edge), at a tile. */
export function wildEdge(c: WildCave, x: number, y: number): number {
  const d = DMath.hypot2(x - c.x, y - c.y);
  return d / (c.R * (0.85 + 0.3 * fbm(x / 180, y / 180, c.seed % 9973)));
}

/** The trail distance (tiles) from a tile to the nearest of a cavern's tunnels' lines (segments near the chunk only). */
function trailDist(c: WildCave, segs: [number, number, number, number][], x: number, y: number): number {
  let best = Infinity;
  for (const [ax, ay, bx, by] of segs) {
    const ex = bx - ax, ey = by - ay, ll = ex * ex + ey * ey;
    const q = ll > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / ll)) : 0;
    const d = DMath.hypot2(x - ax - ex * q, y - ay - ey * q);
    if (d < best) best = d;
  }
  return best;
}

/** A tile of wild ground: its floor and what stands on it, at a level `off` from the cavern's (U11); a bridge across at the cavern's own level. */
type Tile = { g: number; o: number; off: number; bridge?: boolean } | null;

/** How many levels above the cavern's floor its open air reaches (its terraces' tops), by kind (U11). */
const TOP: Partial<Record<DeepKind, number>> = { cavern: 3, fungal: 3, ruins: 2 };

type Layer = { ground: Uint8Array; object: Uint8Array; area: Uint16Array };

/**
 * Lays a cavern's wild ground into a chunk where nothing is laid yet, on its levels (U11): its floor
 * at the cavern's level, its terraces above it and its sunken lakes, cracks and lava channels below
 * it, rock where floors of different levels meet, open air over all of it up to the top of its
 * terraces, stairs here and there up a terrace or down into a crack, and bridges where its trails
 * cross what is sunk. Marks what it lays as dug (so the tunnels open into it as into any cavern:
 * local/tunnels.ts).
 */
export function layWild(c: WildCave, cx: number, cy: number, layerAt: (z: number) => Layer, dugAt: (z: number) => Uint8Array, area: number): void {
  const tx0 = cx * CHUNK, ty0 = cy * CHUNK, key = c.seed % 9973, z = c.z;
  // The trails' segments that come near the chunk.
  const segs: [number, number, number, number][] = [];
  for (const l of c.lines) for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1], b = l.pts[i];
    if (Math.max(a[0], b[0]) + 4 >= tx0 && Math.min(a[0], b[0]) - 4 < tx0 + CHUNK && Math.max(a[1], b[1]) + 4 >= ty0 && Math.min(a[1], b[1]) - 4 < ty0 + CHUNK) segs.push([a[0], a[1], b[0], b[1]]);
  }
  const W = CHUNK + 2, tiles: Tile[] = new Array(W * W).fill(null), trailed = new Uint8Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = tx0 + i - 1, y = ty0 + j - 1;
    const rr = wildEdge(c, x, y);
    if (rr >= 1) continue;
    const tr = segs.length ? trailDist(c, segs, x, y) : Infinity;
    if (tr < 1.8) trailed[j * W + i] = 1;
    tiles[j * W + i] = wildTile(c, key, x, y, rr, tr);
  }
  const rock = O('rock_wall'), cave = G('cave_floor'), air = G('air'), bridge = G('bridge');
  const top = c.warren ? 0 : TOP[c.kind] ?? 0;
  const put = (lv: number, k: number, g: number, o: number, dug = true): boolean => {
    const L = layerAt(lv);
    if (L.ground[k]) return false;
    L.ground[k] = g;
    L.object[k] = o;
    L.area[k] = area;
    if (dug) dugAt(lv)[k] = 1;
    return true;
  };
  for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) {
    const k = (j - 1) * CHUNK + (i - 1), q = j * W + i, t = tiles[q];
    // Its floors: the wild ground's, and a bridge across at the cavern's level.
    if (t) {
      put(z + t.off, k, t.g, t.o);
      if (t.bridge) put(z, k, bridge, 0);
    }
    // Rock where a neighbour's floor meets it: none here, or this tile's floor higher than the neighbour's.
    const walls = new Set<number>();
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const n = tiles[q + b * W + a];
      if (!n || (a === 0 && b === 0)) continue;
      for (const lv of n.bridge ? [z + n.off, z] : [z + n.off]) {
        if (!t) walls.add(lv);
        else if (lv !== z + t.off && !(t.bridge && lv === z) && lv < z + t.off) walls.add(lv);
      }
    }
    for (const lv of walls) put(lv, k, cave, rock);
    if (!t) continue;
    // Open air above its floor, up to the top of the cavern's terraces (or its own level, over what is sunk).
    for (let lv = z + t.off + 1; lv <= z + Math.max(0, top); lv++) if (!(t.bridge && lv === z)) put(lv, k, air, 0, false);
  }
  // Stairs: here and there from the cavern's floor up a terrace, or down into what is sunk.
  const stairsUp = O('stairs_up'), stairsDown = O('stairs_down');
  for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) {
    const q = j * W + i, t = tiles[q], x = tx0 + i - 1, y = ty0 + j - 1;
    if (!t || t.off !== 0 || t.bridge || trailed[q] || t.o || c.kind === 'rift' || th(x, y, key + 101) >= 0.02) continue;
    let to = 0;
    for (let b = -1; b <= 1 && !to; b++) for (let a = -1; a <= 1 && !to; a++) {
      const n = tiles[q + b * W + a];
      if (n && !n.bridge && n.off !== 0 && Math.abs(a) + Math.abs(b) === 1) to = n.off;
    }
    if (!to) continue;
    const k = (j - 1) * CHUNK + (i - 1);
    const here = layerAt(z), there = layerAt(z + to);
    if (here.ground[k] !== t.g) continue;
    here.object[k] = to > 0 ? stairsUp : stairsDown;
    there.ground[k] = t.g === air ? cave : t.g;
    there.object[k] = to > 0 ? stairsDown : stairsUp;
    there.area[k] = area;
    dugAt(z + to)[k] = 1;
  }
}

/** What a tile of a cavern's wild ground is: its floor and what stands on it; null where it is rock. */
function wildTile(c: WildCave, key: number, x: number, y: number, rr: number, trail: number): Tile {
  const n1 = fbm(x / 55, y / 55, key), n2 = smooth2(x / 16, y / 16, key + 7), h = th(x, y, key + 13);
  const onTrail = trail < 1.8;
  const kind = c.kind;
  const T0: Record<DeepKind, number> = { cavern: 0.53, fungal: 0.56, lake: 0.58, sea: 0.6, rift: 0.54, ruins: 0.56, abyss: 0.55, chasm: 0.53, hall: 0.6 };
  const T = T0[kind] - Math.max(0, rr - 0.8) * 0.8;
  // Rock masses, and smaller pillars and spurs of rock among the open floor.
  let open = n1 < T && smooth2(x / 5, y / 5, key + 3) < 0.86;
  if (c.warren) open = Math.abs(fbm(x / 30, y / 30, key + 21) - 0.5) < 0.045 || Math.abs(fbm(x / 30, y / 30, key + 23) - 0.5) < 0.045 || (n2 > 0.82 && n1 < T);
  // The floor of the kind (and of a trail through it).
  const floorOf: Partial<Record<DeepKind, string>> = { fungal: 'mycelium', rift: 'lava_rock', hall: 'floor_flags', ruins: 'cave_floor' };
  const floor = G(floorOf[kind] ?? 'cave_floor');
  if (!open && !onTrail) return null;
  // Water, lava and cracks, then what stands on the floor.
  let g = floor, o = 0, wet = false, pit = false;
  if (kind === 'lake' || kind === 'sea') {
    const sea = kind === 'sea';
    const m = (1 - rr) * (sea ? 1.3 : 0.9) + (fbm(x / (sea ? 120 : 90), y / (sea ? 120 : 90), key + 31) - 0.5) * (sea ? 0.8 : 0.9);
    const isle = n2 > (sea ? 0.8 : 0.78) && m < (sea ? 0.9 : 0.7);
    if (m > (sea ? 0.35 : 0.42) && !isle) {
      wet = true;
      g = G(m > (sea ? 0.45 : 0.55) ? 'water_deep' : 'water_shallow');
    } else if (m > (sea ? 0.28 : 0.36)) g = G(sea ? 'sand' : h < 0.5 ? 'sand' : 'gravel');
    else if (isle) g = G('gravel');
    if (!wet && h < (sea ? 0.02 : 0.01)) o = O('boulder');
  } else if (kind === 'rift') {
    const rib = Math.abs(fbm(x / 70, y / 70, key + 41) - 0.5);
    if (rib < 0.02) {
      wet = true;
      g = G('lava');
    } else if (rib < 0.04) g = G('lava_crust');
    else if (h < 0.003) o = O('fumarole');
  } else if (kind === 'chasm' || kind === 'abyss') {
    const crack = Math.abs(fbm(x / 80, y / 80, key + 51) - 0.5) < 0.035;
    const maw = kind === 'abyss' && rr < 0.22 + 0.08 * (n2 - 0.5);
    if (crack || maw) pit = true;
    else o = h < 0.02 ? O('stones') : h < 0.03 ? O('glowcap') : 0;
  } else if (kind === 'fungal') {
    const wood = fbm(x / 30, y / 30, key + 61);
    o = wood > 0.55 && h < 0.22 ? O('mushroom_giant') : h < 0.29 ? O('mushrooms') : h < 0.34 ? O('glowcap') : 0;
  } else if (kind === 'ruins') {
    if (fbm(x / 40, y / 40, key + 71) > 0.5) g = G('floor_flags');
    const gx = ((x % 22) + 22) % 22, gy = ((y % 22) + 22) % 22;
    o = (gx === 0 || gy === 0) && n2 > 0.35 && h < 0.75 ? O('ruin_wall') : h < 0.03 ? O('rubble') : h < 0.036 ? O('pillar') : h < 0.0365 ? O('statue') : h < 0.046 ? O('glowcap') : 0;
  } else if (kind === 'hall') {
    o = ((x % 7) + 7) % 7 === 0 && ((y % 7) + 7) % 7 === 0 && n2 > 0.3 ? O('pillar') : h < 0.004 ? O('rubble') : 0;
  } else {
    // A great cavern: crystal fields, still pools, stalagmites and loose stones.
    const field = fbm(x / 140, y / 140, key + 81) > 0.66;
    if (!c.warren && n2 < 0.1) {
      wet = true;
      g = G(n2 < 0.06 ? 'water_deep' : 'water_shallow');
    } else o = field && n2 > 0.4 && h < 0.14 ? O('crystal') : h < 0.015 ? O('stones') : n2 > 0.65 && h < 0.024 ? O('pillar') : h < 0.04 ? O('glowcap') : 0;
  }
  // Levels (U11): a lake's water lies two levels down below cliffs, a crack four (an abyss's maw
  // eight), a lava channel one; a trail crosses what is sunk by a bridge at the cavern's level (a
  // sea's by its shoals, as before). Terraces rise one to three levels in the great caverns, the
  // fungal forests and the ruins (not on a trail, nor in a warren).
  let off = 0, bridge = false;
  if (pit) {
    off = kind === 'abyss' && rr < 0.3 ? -8 : -4;
    g = floor;
    o = h < 0.05 ? O('stones') : h < 0.06 ? O('bones') : 0;
  } else if (wet && kind === 'lake') off = -2;
  else if (wet && kind === 'rift') off = -1;
  else if (!c.warren && (kind === 'cavern' || kind === 'fungal' || kind === 'ruins') && !onTrail) {
    const tf = fbm(x / 110, y / 110, key + 91);
    off = tf > 0.62 ? 3 : tf > 0.585 ? 2 : tf > 0.555 ? 1 : 0;
    if (off && kind === 'ruins') off = Math.min(off, 2);
  }
  // A trail: its floor open and clear (a bridge over what is sunk, shoals across a sea).
  if (onTrail) {
    if (off < 0) bridge = true;
    else {
      o = 0;
      if (wet) g = G('sand');
      else if (g === G('lava_crust')) g = floor;
    }
  }
  return { g, o, off, ...(bridge ? { bridge } : {}) };
}
