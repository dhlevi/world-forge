/**
 * The tunnels of the deep laid end to end on the local map (docs/design/underworld.md, the deep on
 * foot): every tunnel and deep road between two caverns, and every great shaft, as a passage
 * through the rock at its level, walkable all the way from one cavern to the next. The travel map of
 * the deep remains the quick way; this is the hard way, step by step.
 *
 * - **Where:** along the tunnel's line (gen/underworld.ts `pts`) in tiles, straight between its
 *   points; its stopping places (local/deep.ts planDeepStop) lie on the same line.
 * - **How wide:** about four tiles in a natural tunnel (its width wandering), five on a deep road,
 *   with walls of rock (dressed stone on a road) where nothing else is laid. Since U10 (the wild
 *   deep on foot) a natural tunnel widens into chambers with rock standing in them, throws off blind
 *   pockets, and passes through stretches of fungus, crystal and flooded reach; a deep road widens
 *   into pillared halls (`shapeAt`).
 * - **What it breaks through:** only the rock and the walls of caverns and stopping places (so it
 *   opens into them); never a building or a city's street.
 * - **A great shaft** goes down in flights (local/deep.ts `SHAFT_FLIGHT`): at each, a stair down on
 *   the upper level and a stair up on the lower, on the same tile.
 *
 * Pure and deterministic, as local/under.ts.
 */
import type { Underworld } from '../gen/underworld';
import { G, O } from './tiles';
import { deepLevel, tunnelParts, tunnelTitle } from './deep';

const CHUNK = 64;

/** A line of tiles through points, as a tunnel's (its length along it and its box). */
export function lineThrough(ti: number, pts: [number, number][], road: boolean, shaft: boolean, title: string, z?: number): TunnelLine {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const ex = pts[i][0] - pts[i - 1][0], ey = pts[i][1] - pts[i - 1][1];
    cum.push(cum[i - 1] + Math.sqrt(ex * ex + ey * ey));
  }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { ti, pts, cum, len: cum[cum.length - 1] || 1, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), road, shaft, title, ...(z !== undefined ? { z } : {}) };
}

/** A tunnel's line in tiles, its length along it, and its bounding box (tiles). */
export interface TunnelLine {
  ti: number;
  pts: [number, number][];
  /** Tiles along the line to each point. */
  cum: number[];
  len: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  road: boolean;
  shaft: boolean;
  title: string;
  /** A branch's side passage (U9: gen/deep-branches.ts): at one level all along, its tunnel's (`ti` is the tunnel it leaves). */
  z?: number;
}

/** The lines of the tunnels between caverns (not the ways up to the surface), in tiles. */
export function tunnelLines(u: Underworld, tileAt: (lon: number, lat: number) => [number, number]): TunnelLine[] {
  const out: TunnelLine[] = [];
  u.tunnels.forEach((t, ti) => {
    if (t.b < 0) return;
    const pts = t.pts.map((p) => tileAt(p[0], p[1]));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const ex = pts[i][0] - pts[i - 1][0], ey = pts[i][1] - pts[i - 1][1];
      cum.push(cum[i - 1] + Math.sqrt(ex * ex + ey * ey));
    }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    out.push({
      ti, pts, cum, len: cum[cum.length - 1] || 1, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys),
      road: t.road, shaft: t.tier === 2, title: tunnelTitle(u, t),
    });
  });
  return out;
}

/** The tile a share `f` of the way along a tunnel's line. */
export function linePoint(l: TunnelLine, f: number): [number, number] {
  const want = Math.max(0, Math.min(1, f)) * l.len;
  for (let i = 1; i < l.pts.length; i++) {
    if (want <= l.cum[i] || i === l.pts.length - 1) {
      const seg = l.cum[i] - l.cum[i - 1], q = seg > 0 ? Math.min(1, (want - l.cum[i - 1]) / seg) : 0;
      const a = l.pts[i - 1], b = l.pts[i];
      return [Math.round(a[0] + (b[0] - a[0]) * q), Math.round(a[1] + (b[1] - a[1]) * q)];
    }
  }
  return l.pts[0];
}

/** The nearest point of a line to a tile: its distance (tiles) and the share of the way along. */
export function nearestOn(l: TunnelLine, x: number, y: number, segs?: number[]): { d: number; f: number } {
  let best = { d: Infinity, f: 0 };
  for (const i of segs ?? l.pts.map((_, j) => j).slice(1)) {
    const a = l.pts[i - 1], b = l.pts[i], ex = b[0] - a[0], ey = b[1] - a[1], ll = ex * ex + ey * ey;
    const q = ll > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / ll)) : 0;
    const px = a[0] + ex * q, py = a[1] + ey * q, d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
    if (d < best.d) best = { d, f: (l.cum[i - 1] + Math.sqrt(ll) * q) / l.len };
  }
  return best;
}

/** What a tile of a passage is: its distance from the line and the width there, its place along it, its chamber and stretch (U10). */
interface Shape {
  d: number;
  wid: number;
  f: number;
  /** Tiles along the line from its first end. */
  s: number;
  /** How much wider a chamber makes it here (tiles). */
  room: number;
  pocket: boolean;
  zone: 'plain' | 'fungus' | 'crystal' | 'flooded';
  /** The signed offset from the line (left of the way positive). */
  o: number;
  /** Over a drop (U11): the floor three levels down, a bridge across the middle. */
  drop?: boolean;
}

/** A smooth noise along a line (0 to 1), its value at whole steps drawn from a hash. */
function smooth1(v: number, key: number): number {
  const i = Math.floor(v), q = v - i, a = th(i, key, 51), b = th(i + 1, key, 51), e = q * q * (3 - 2 * q);
  return a + (b - a) * e;
}

/** A smooth noise over the tiles (0 to 1). */
function smooth2(x: number, y: number, key: number): number {
  const i = Math.floor(x), j = Math.floor(y), qx = x - i, qy = y - j, ex = qx * qx * (3 - 2 * qx), ey = qy * qy * (3 - 2 * qy);
  const a = th(i, j, key), b = th(i + 1, j, key), c = th(i, j + 1, key), dd = th(i + 1, j + 1, key);
  return (a + (b - a) * ex) * (1 - ey) + (c + (dd - c) * ex) * ey;
}

/**
 * The passage of a line at a tile, or null where it is rock (U10, the wild deep on foot): a natural
 * tunnel widens into chambers now and then, throws off short blind pockets to one side, and passes
 * through stretches of fungus wood, crystal and flooded reach; a deep road widens into pillared
 * halls; a great shaft keeps its width. Never closed along the line itself.
 */
function shapeAt(l: TunnelLine, key: number, half: number, x: number, y: number, segs: number[]): Shape | null {
  const { d, f, o } = nearestSigned(l, x, y, segs);
  if (d > 32) return null;
  const s = f * l.len, ends = Math.min(s, l.len - s);
  const wild = !l.road && !l.shaft;
  const wid = half + (wild ? 0.7 * (th(Math.floor(x / 5), Math.floor(y / 5), 3) - 0.5) : 0);
  // Chambers: where the line's noise is high, the passage widens (not near its ends).
  let room = 0;
  if (!l.shaft && ends > 24) {
    const n = smooth1(s / 80, key);
    if (l.road) room = n > 0.72 ? ((n - 0.72) / 0.28) * 4 : 0;
    else if (n > 0.6) room = ((n - 0.6) / 0.4) * (l.z !== undefined ? 4 : 9) * (0.7 + 0.6 * smooth2(x / 7, y / 7, key + 9));
  }
  const zn = wild && ends > 12 ? smooth1(s / 260, key + 5) : 0.5;
  const zone: Shape['zone'] = zn < 0.18 ? 'fungus' : zn < 0.28 ? 'crystal' : zn > 0.84 ? 'flooded' : 'plain';
  if (d <= wid + room) {
    // A drop across the way (U11): every 500 tiles or so, now and then, the floor falls away for a
    // few tiles, and a bridge crosses it.
    let drop = false;
    if (wild && l.z === undefined && ends > 60) {
      const p = Math.floor(s / 500), s0 = p * 500 + 250 + (th(p, l.ti, 63) - 0.5) * 200, len = 5 + 4 * th(p, l.ti, 65);
      drop = th(p, l.ti, 61) < 0.35 && s >= s0 && s <= s0 + len;
    }
    return { d, wid: wid + room, f, s, room, pocket: false, zone, o, ...(drop ? { drop } : {}) };
  }
  // A blind pocket: every 70 tiles or so, now and then, a short passage off to one side ending in a small chamber.
  if (wild && l.z === undefined && ends > 20) {
    const pi = Math.floor(s / 70);
    for (const p of [pi - 1, pi, pi + 1]) {
      if (th(p, l.ti, 33) >= 0.45) continue;
      const s0 = p * 70 + 35 + (th(p, l.ti, 31) - 0.5) * 30, sign = th(p, l.ti, 35) < 0.5 ? 1 : -1, len = 8 + 14 * th(p, l.ti, 37);
      const a = o * sign, across = s - s0;
      if ((a > 0 && a < len && Math.abs(across) < 1.4) || (a - len) * (a - len) + across * across < 2.6 * 2.6) return { d, wid: wid + room, f, s, room, pocket: true, zone, o };
    }
  }
  return null;
}

/** The nearest point of a line to a tile: its distance, its share of the way along, and the signed offset (left of the way positive). */
function nearestSigned(l: TunnelLine, x: number, y: number, segs: number[]): { d: number; f: number; o: number } {
  let best = { d: Infinity, f: 0, o: 0 };
  for (const i of segs) {
    const a = l.pts[i - 1], b = l.pts[i], ex = b[0] - a[0], ey = b[1] - a[1], ll = ex * ex + ey * ey;
    const q = ll > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / ll)) : 0;
    const px = a[0] + ex * q, py = a[1] + ey * q, d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
    if (d < best.d) best = { d, f: (l.cum[i - 1] + Math.sqrt(ll) * q) / l.len, o: ll > 0 ? (ex * (y - a[1]) - ey * (x - a[0])) / Math.sqrt(ll) : 0 };
  }
  return best;
}

/** A small hash of a tile, for the walls' wandering and the loose stones. */
function th(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Lays the tunnels that pass through a chunk on their levels. `dug` marks the tiles laid by the
 * places below (caverns, stops): their walls may be broken through, nothing else already there.
 */
export function layTunnels(
  u: Underworld, lines: TunnelLine[], cx: number, cy: number,
  layerAt: (z: number) => { ground: Uint8Array; object: Uint8Array; area: Uint16Array }, dugAt: (z: number) => Uint8Array | undefined,
  areaOf: (s: string) => number, wallIds: Set<number>,
): void {
  const tx0 = cx * CHUNK, ty0 = cy * CHUNK;
  const rock = O('rock_wall'), stone = O('wall_stone'), cave = G('cave_floor'), flags = G('floor_flags');
  const stairsDown = O('stairs_down'), stairsUp = O('stairs_up');
  const glow = O('glowcap'), stones = O('stones'), pillar = O('pillar'), giant = O('mushroom_giant'), caps = O('mushrooms'), crystal = O('crystal');
  const mycel = G('mycelium'), shallow = G('water_shallow'), deep = G('water_deep'), air = G('air'), bridge = G('bridge');
  for (const l of lines) {
    const wild = !l.road && !l.shaft;
    // How far from its line a tunnel may reach: its chambers, and its blind pockets (U10).
    const M = wild ? 32 : l.road ? 10 : 6;
    if (l.x1 + M < tx0 || l.x0 - M >= tx0 + CHUNK || l.y1 + M < ty0 || l.y0 - M >= ty0 + CHUNK) continue;
    // The stretches of its line that come near the chunk.
    const segs: number[] = [];
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i];
      if (Math.max(a[0], b[0]) + M >= tx0 && Math.min(a[0], b[0]) - M < tx0 + CHUNK && Math.max(a[1], b[1]) + M >= ty0 && Math.min(a[1], b[1]) - M < ty0 + CHUNK) segs.push(i);
    }
    if (!segs.length) continue;
    const t = u.tunnels[l.ti];
    const half = l.road ? 2.5 : l.shaft ? 2.2 : l.z !== undefined ? 1.6 : 1.9;
    const area = areaOf(l.title);
    // (Each line's own noise: a tunnel's and a branch's passage differ.)
    const key = l.ti * 7 + (l.z !== undefined ? 3 : 1);
    // A great shaft's flights: where its level changes, and the levels either side.
    const flights: { f: number; za: number; zb: number }[] = [];
    if (l.shaft) {
      let z = deepLevel(u, t, 0);
      for (let s = 1; s <= 400; s++) {
        const f = s / 400, zf = deepLevel(u, t, f);
        if (zf !== z) {
          flights.push({ f: f - 1 / 800, za: z, zb: zf });
          z = zf;
        }
      }
    }
    // The passage's shape over the chunk and a tile round it: open (1), and what each open tile is.
    const W = CHUNK + 2, open = new Uint8Array(W * W), info: Shape[] = new Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = tx0 + i - 1, y = ty0 + j - 1;
      const sh = shapeAt(l, key, half, x, y, segs);
      if (sh) {
        open[j * W + i] = 1;
        info[j * W + i] = sh;
      }
    }
    const lay = (x: number, y: number, z: number, sh: Shape | undefined, wall: boolean) => {
      const L = layerAt(z), dug = dugAt(z), k = (y - ty0) * CHUNK + (x - tx0);
      // (A branch's side passage breaks through the wall of the tunnel it leaves, near its start.)
      const side = l.z !== undefined && (sh?.s ?? Infinity) < 8 && (L.object[k] === rock || L.object[k] === stone);
      const mine = !L.ground[k], breaks = side || (!!dug?.[k] && wallIds.has(L.object[k]));
      if (sh) {
        if (!mine && !breaks) return;
        if (mine) L.area[k] = area;
        L.ground[k] = l.road ? flags : cave;
        L.object[k] = 0;
        if (l.road) {
          // A pillared hall on a deep road: its columns in two rows.
          if (sh.room > 1.5 && Math.abs(sh.d - (sh.wid - 1.4)) < 0.6 && Math.floor(sh.s) % 5 === 0) L.object[k] = pillar;
          return;
        }
        if (l.shaft) {
          L.object[k] = th(x, y, 7) < 0.012 ? stones : 0;
          return;
        }
        if (sh.drop && mine) {
          // The bridge across the middle; open air either side, down to the floor of the drop.
          if (Math.abs(sh.o) >= 1.3) L.ground[k] = air;
          else L.ground[k] = bridge;
          for (let dz = 1; dz <= 2; dz++) {
            const A = layerAt(z - dz);
            if (!A.ground[k]) {
              A.ground[k] = air;
              A.area[k] = area;
            }
          }
          const B = layerAt(z - 3);
          if (!B.ground[k]) {
            B.ground[k] = th(x, y, 71) < 0.3 ? shallow : cave;
            B.object[k] = th(x, y, 73) < 0.06 ? stones : th(x, y, 74) < 0.01 ? O('bones') : 0;
            B.area[k] = area;
          }
          return;
        }
        const r = th(x, y, 11), off = sh.d > 1.3;
        // Rock left standing in a chamber: the way splits about it.
        if (sh.room > 2 && off && sh.d < sh.wid - 1 && !sh.pocket && th(Math.floor(x / 3), Math.floor(y / 3), 23 + l.ti) < 0.1) {
          L.object[k] = rock;
          return;
        }
        if (sh.zone === 'fungus') {
          L.ground[k] = mycel;
          L.object[k] = off && r < 0.05 ? giant : r < 0.11 ? caps : r < 0.16 ? glow : 0;
        } else if (sh.zone === 'crystal') L.object[k] = off && r < 0.08 ? crystal : r < 0.1 ? glow : r < 0.115 ? stones : 0;
        else if (sh.zone === 'flooded') {
          L.ground[k] = sh.room > 2 && sh.d > 2.4 && smooth2(x / 6, y / 6, key) > 0.62 ? deep : shallow;
          L.object[k] = 0;
        } else L.object[k] = r < 0.012 ? stones : r < 0.02 ? glow : 0;
      } else if (wall && mine) {
        L.ground[k] = l.road ? flags : cave;
        L.object[k] = l.road ? stone : rock;
        L.area[k] = area;
      }
    };
    for (let y = ty0; y < ty0 + CHUNK; y++) for (let x = tx0; x < tx0 + CHUNK; x++) {
      const q = (y - ty0 + 1) * W + (x - tx0 + 1), sh = info[q];
      let wall = false;
      if (!sh) {
        for (let b = -1; b <= 1 && !wall; b++) for (let a = -1; a <= 1 && !wall; a++) if (open[q + b * W + a]) wall = true;
        if (!wall) continue;
      }
      // (A wall tile's level: that of the nearest open tile's place along the line.)
      const f = sh ? sh.f : nearestOn(l, x, y, segs).f;
      lay(x, y, l.z ?? deepLevel(u, t, f), sh, wall);
      // Near a flight of a shaft's stair, the passage is on both levels (so the stair has a floor at each).
      for (const fl of flights) if (Math.abs(f - fl.f) * l.len < 4) lay(x, y, deepLevel(u, t, f) === fl.za ? fl.zb : fl.za, sh, wall);
    }
    // The stairs of the flights: down on the upper level, up on the lower, on one tile.
    for (const fl of flights) {
      const [sx, sy] = linePoint(l, fl.f);
      if (sx < tx0 || sx >= tx0 + CHUNK || sy < ty0 || sy >= ty0 + CHUNK) continue;
      const k = (sy - ty0) * CHUNK + (sx - tx0), hi = Math.max(fl.za, fl.zb), lo = Math.min(fl.za, fl.zb);
      for (const [z, o] of [[hi, stairsDown], [lo, stairsUp]] as const) {
        const L = layerAt(z);
        if (!L.ground[k]) L.ground[k] = cave;
        L.object[k] = o;
        L.area[k] = area;
      }
    }
  }
}

/** Where a tunnel's stopping place `k` lies, on its line (as the tunnels are laid). */
export function stopTile(lines: Map<number, TunnelLine>, u: Underworld, ti: number, k: number): [number, number] | null {
  const l = lines.get(ti), t = u.tunnels[ti];
  return l && t ? linePoint(l, k / tunnelParts(t)) : null;
}
