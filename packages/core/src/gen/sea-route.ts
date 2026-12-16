/**
 * Ways by sea between ports (docs/design/water.md, W4): a ship's course kept to open water, found
 * in two passes.
 *
 * - **On the world's grid** (`coarseSeaRoute`): across the world's water cells (sea, and a lake for
 *   ports on the same lake), the shortest way, eight ways from each cell. A lane between ports
 *   (game worker/markets.ts) is kept only if there is one, and not too roundabout; its length is the
 *   lane's.
 * - **At the coast's own detail** (`fineSeaRoute`): within a corridor about that way, on a finer
 *   grid of the water as the travel map draws it (gen/detail.ts), the course a ship sails, round the
 *   headlands and islands; then pulled taut where open water allows. Its length sets the voyage's
 *   days, and the ship is seen to follow it.
 */
import { DMath } from '../dmath';
import { EARTH_RADIUS_KM } from './grid';
import { MinHeap } from './heap';
import type { DetailSampler, DetailWorld } from './detail';

export type LL = [number, number];

export interface SeaRoute {
  /** The course, port to port (lon/lat). */
  pts: LL[];
  /** Its length (km). */
  km: number;
}

const DEG = Math.PI / 180;

export function greatKm(a: LL, b: LL): number {
  const la1 = a[1] * DEG, la2 = b[1] * DEG, dl = (b[0] - a[0]) * DEG;
  const s1 = DMath.sin((la2 - la1) / 2), s2 = DMath.sin(dl / 2);
  const h = s1 * s1 + DMath.cos(la1) * DMath.cos(la2) * s2 * s2;
  return 2 * EARTH_RADIUS_KM * DMath.asin(Math.min(1, Math.sqrt(h)));
}

/** The length of a course (km). */
export function courseKm(pts: LL[]): number {
  let km = 0;
  for (let i = 1; i < pts.length; i++) km += greatKm(pts[i - 1], pts[i]);
  return km;
}

/** Water on the world's grid (a cell): the sea, or a lake. */
function cellWater(w: Pick<DetailWorld, 'height' | 'lakeDepth' | 'waterLevel'>, c: number): boolean {
  return w.height[c] <= 0 || (!!w.lakeDepth && w.lakeDepth[c] > 1 && w.height[c] < w.waterLevel[c]);
}

/**
 * The shortest way by water across the world's grid from one port to another (each to the nearest
 * water cell within a few cells of it), or null if there is none within `maxKm`.
 */
export function coarseSeaRoute(w: Pick<DetailWorld, 'W' | 'H' | 'height' | 'lakeDepth' | 'waterLevel'>, a: LL, b: LL, maxKm: number): SeaRoute | null {
  const { W, H } = w;
  const cellOf = (p: LL) => {
    const i = ((Math.floor(((p[0] + 180) / 360) * W) % W) + W) % W, j = Math.min(H - 1, Math.max(0, Math.floor(((90 - p[1]) / 180) * H)));
    return j * W + i;
  };
  const llOf = (c: number): LL => [((c % W) + 0.5) / W * 360 - 180, 90 - (Math.floor(c / W) + 0.5) / H * 180];
  const nearWater = (p: LL): number => {
    const c0 = cellOf(p), i0 = c0 % W, j0 = Math.floor(c0 / W);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 3 && best < 0; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const j = j0 + dj;
        if (j < 0 || j >= H) continue;
        const c = j * W + ((((i0 + di) % W) + W) % W);
        if (!cellWater(w, c)) continue;
        const d = greatKm(p, llOf(c));
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
    }
    return best;
  };
  const s = nearWater(a), g = nearWater(b);
  if (s < 0 || g < 0) return null;
  const gl = llOf(g);
  const dist = new Map<number, number>([[s, 0]]), prev = new Map<number, number>();
  const heap = new MinHeap(256);
  heap.push(s, greatKm(llOf(s), gl));
  const done = new Set<number>();
  let found = s === g;
  while (heap.size && !found) {
    const u = heap.pop();
    if (done.has(u)) continue;
    done.add(u);
    if (u === g) {
      found = true;
      break;
    }
    const du = dist.get(u)!, lu = llOf(u), iu = u % W, ju = Math.floor(u / W);
    if (du > maxKm) continue;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const j = ju + dj;
      if (j < 0 || j >= H) continue;
      const v = j * W + ((((iu + di) % W) + W) % W);
      if (done.has(v) || !cellWater(w, v)) continue;
      const dv = du + greatKm(lu, llOf(v));
      if (dv < (dist.get(v) ?? Infinity)) {
        dist.set(v, dv);
        prev.set(v, u);
        heap.push(v, dv + greatKm(llOf(v), gl));
      }
    }
  }
  if (!found) return null;
  const cells = [g];
  while (cells[cells.length - 1] !== s) cells.push(prev.get(cells[cells.length - 1])!);
  cells.reverse();
  const pts: LL[] = [a, ...cells.map(llOf), b];
  const km = courseKm(pts);
  return km <= maxKm ? { pts, km } : null;
}

/** Options of the fine pass: its grid (km a cell), how far about the world-grid way it looks (km). */
export interface FineOptions {
  cellKm?: number;
  corridorKm?: number;
  /** The detail the water is sampled at (km a pixel, as gen/detail.ts takes it). */
  pxKm?: number;
}

/**
 * The course a ship sails at the coast's own detail, within a corridor about the world-grid way:
 * from open water off one port to open water off the other, round what land lies between, then
 * pulled taut. Null if no way is found within the corridor.
 */
export function fineSeaRoute(sp: DetailSampler, coarse: SeaRoute, o: FineOptions = {}): SeaRoute | null {
  const cellKm = o.cellKm ?? 1.5, corridor = o.corridorKm ?? 40, pxKm = o.pxKm ?? 0.5;
  const a = coarse.pts[0], b = coarse.pts[coarse.pts.length - 1];
  // A local plane in km about the first port (east, north), longitude kept continuous.
  const lon0 = a[0], lat0 = a[1], kx = (EARTH_RADIUS_KM * DEG) * DMath.cos(lat0 * DEG), ky = EARTH_RADIUS_KM * DEG;
  const toXY = (p: LL): [number, number] => {
    let dl = p[0] - lon0;
    dl -= Math.round(dl / 360) * 360;
    return [dl * kx, (p[1] - lat0) * ky];
  };
  const toLL = (x: number, y: number): LL => [lon0 + x / kx, lat0 + y / ky];
  const line = coarse.pts.map(toXY);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of line) {
    x0 = Math.min(x0, x - corridor);
    y0 = Math.min(y0, y - corridor);
    x1 = Math.max(x1, x + corridor);
    y1 = Math.max(y1, y + corridor);
  }
  const NX = Math.ceil((x1 - x0) / cellKm) + 1, NY = Math.ceil((y1 - y0) / cellKm) + 1;
  if (NX * NY > 4e6) return null;
  const cx = (i: number) => x0 + (i + 0.5) * cellKm, cy = (j: number) => y0 + (j + 0.5) * cellKm;
  const distToLine = (x: number, y: number) => {
    let best = Infinity;
    for (let k = 0; k + 1 < line.length; k++) {
      const [ax, ay] = line[k], [bx, by] = line[k + 1];
      const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2)) : 0;
      best = Math.min(best, DMath.hypot2(ax + vx * t - x, ay + vy * t - y));
    }
    return best;
  };
  const wetAt = (x: number, y: number) => {
    const [lon, lat] = toLL(x, y);
    return sp.isWater(lon, lat, sp.height(lon, lat, pxKm));
  };
  // Water in each cell, found as it is wanted (0 unknown, 1 water, 2 land or out of the corridor).
  const known = new Uint8Array(NX * NY);
  const wet = (c: number) => {
    if (!known[c]) {
      const x = cx(c % NX), y = cy(Math.floor(c / NX));
      known[c] = distToLine(x, y) <= corridor && wetAt(x, y) ? 1 : 2;
    }
    return known[c] === 1;
  };
  const cellAt = (x: number, y: number) => {
    const i = Math.floor((x - x0) / cellKm), j = Math.floor((y - y0) / cellKm);
    return i >= 0 && j >= 0 && i < NX && j < NY ? j * NX + i : -1;
  };
  // Open water off each port: the nearest water cell within 20 km.
  const offshore = (p: [number, number]) => {
    const c0 = cellAt(p[0], p[1]);
    if (c0 < 0) return -1;
    const i0 = c0 % NX, j0 = Math.floor(c0 / NX), R = Math.ceil(20 / cellKm);
    for (let r = 0; r <= R; r++) {
      let best = -1, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= NX || j >= NY) continue;
        const c = j * NX + i;
        if (!wet(c)) continue;
        const d = DMath.hypot2(di, dj);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  };
  const pa = toXY(a), pb = toXY(b);
  const s = offshore(pa), g = offshore(pb);
  if (s < 0 || g < 0) return null;
  const gx = cx(g % NX), gy = cy(Math.floor(g / NX));
  const dist = new Float64Array(NX * NY).fill(Infinity), prev = new Int32Array(NX * NY).fill(-1);
  const closed = new Uint8Array(NX * NY);
  const heap = new MinHeap(1024);
  dist[s] = 0;
  heap.push(s, DMath.hypot2(cx(s % NX) - gx, cy(Math.floor(s / NX)) - gy));
  let found = false;
  while (heap.size) {
    const u = heap.pop();
    if (closed[u]) continue;
    closed[u] = 1;
    if (u === g) {
      found = true;
      break;
    }
    const iu = u % NX, ju = Math.floor(u / NX);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const i = iu + di, j = ju + dj;
      if (i < 0 || j < 0 || i >= NX || j >= NY) continue;
      const v = j * NX + i;
      if (closed[v] || !wet(v)) continue;
      // (Not slipping between two land cells on a slant.)
      if (di && dj && (!wet(ju * NX + i) || !wet(j * NX + iu))) continue;
      const dv = dist[u] + cellKm * (di && dj ? Math.SQRT2 : 1);
      if (dv < dist[v]) {
        dist[v] = dv;
        prev[v] = u;
        heap.push(v, dv + DMath.hypot2(cx(i) - gx, cy(j) - gy));
      }
    }
  }
  if (!found) return null;
  const cells = [g];
  while (cells[cells.length - 1] !== s) cells.push(prev[cells[cells.length - 1]]);
  cells.reverse();
  const xy = cells.map((c) => [cx(c % NX), cy(Math.floor(c / NX))] as [number, number]);
  // Pulled taut: from each point, on to the farthest one (of a few tried, halving) in a clear line
  // over water, the water looked at along it as finely as a third of a cell.
  const clear = (p: [number, number], q: [number, number]) => {
    const n = Math.ceil(DMath.hypot2(q[0] - p[0], q[1] - p[1]) / (cellKm * 0.3));
    for (let k = 1; k < n; k++) {
      const x = p[0] + ((q[0] - p[0]) * k) / n, y = p[1] + ((q[1] - p[1]) * k) / n, c = cellAt(x, y);
      if (c < 0 || !wet(c) || !wetAt(x, y)) return false;
    }
    return true;
  };
  const taut: [number, number][] = [xy[0]];
  for (let k = 0; k < xy.length - 1;) {
    let far = k + 1;
    for (let step = 512; step >= 2; step >>= 1) {
      const m = Math.min(xy.length - 1, k + step);
      if (m > k + 1 && clear(xy[k], xy[m])) {
        far = m;
        break;
      }
    }
    taut.push(xy[far]);
    k = far;
  }
  const pts: LL[] = [a, ...taut.map(([x, y]) => toLL(x, y)), b];
  return { pts, km: courseKm(pts) };
}
