/**
 * The tunnels of the deep laid end to end on the local map (docs/design/underworld.md, the deep on
 * foot): every tunnel and deep road between two caverns, and every great shaft, as a passage
 * through the rock at its level, walkable all the way from one cavern to the next. The travel map of
 * the deep remains the quick way; this is the hard way, step by step.
 *
 * - **Where:** along the tunnel's line (gen/underworld.ts `pts`) in tiles, straight between its
 *   points; its stopping places (local/deep.ts planDeepStop) lie on the same line.
 * - **How wide:** about four tiles in a natural tunnel (its width wandering), five on a deep road,
 *   with walls of rock (dressed stone on a road) where nothing else is laid.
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
  for (const l of lines) {
    if (l.x1 + 6 < tx0 || l.x0 - 6 >= tx0 + CHUNK || l.y1 + 6 < ty0 || l.y0 - 6 >= ty0 + CHUNK) continue;
    // The stretches of its line that come near the chunk.
    const segs: number[] = [];
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i];
      if (Math.max(a[0], b[0]) + 6 >= tx0 && Math.min(a[0], b[0]) - 6 < tx0 + CHUNK && Math.max(a[1], b[1]) + 6 >= ty0 && Math.min(a[1], b[1]) - 6 < ty0 + CHUNK) segs.push(i);
    }
    if (!segs.length) continue;
    const t = u.tunnels[l.ti];
    const half = l.road ? 2.5 : l.shaft ? 2.2 : l.z !== undefined ? 1.6 : 1.9;
    const area = areaOf(l.title);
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
    const lay = (x: number, y: number, z: number, d: number, wid: number, f = 0) => {
      const L = layerAt(z), dug = dugAt(z), k = (y - ty0) * CHUNK + (x - tx0);
      // (A branch's side passage breaks through the wall of the tunnel it leaves, near its start.)
      const side = l.z !== undefined && f * l.len < 8 && (L.object[k] === rock || L.object[k] === stone);
      const mine = !L.ground[k], breaks = side || (!!dug?.[k] && wallIds.has(L.object[k]));
      if (d <= wid) {
        if (mine || breaks) {
          if (mine) L.ground[k] = l.road ? flags : cave;
          L.object[k] = !l.road && th(x, y, 7) < 0.012 ? O('stones') : !l.road && th(x, y, 11) < 0.006 ? O('glowcap') : 0;
          if (mine) L.area[k] = area;
        }
      } else if (d <= wid + 1.5 && mine) {
        L.ground[k] = l.road ? flags : cave;
        L.object[k] = l.road ? stone : rock;
        L.area[k] = area;
      }
    };
    for (let y = ty0; y < ty0 + CHUNK; y++) for (let x = tx0; x < tx0 + CHUNK; x++) {
      const { d, f } = nearestOn(l, x, y, segs);
      const wid = half + (l.road || l.shaft ? 0 : 0.7 * (th(Math.floor(x / 5), Math.floor(y / 5), 3) - 0.5));
      if (d > wid + 1.5) continue;
      lay(x, y, l.z ?? deepLevel(u, t, f), d, wid, f);
      // Near a flight of a shaft's stair, the passage is on both levels (so the stair has a floor at each).
      for (const fl of flights) if (Math.abs(f - fl.f) * l.len < 4) lay(x, y, deepLevel(u, t, f) === fl.za ? fl.zb : fl.za, d, wid);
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
