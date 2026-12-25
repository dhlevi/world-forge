/**
 * Walking in a town by its streets, for the city view (from play, 29 November 2026;
 * docs/design/navigation.md, Cities and towns): walks follow the streets rather than going straight
 * across the roofs. A town's plan draws its main streets and roads as lines, but its lesser streets
 * are the ground between its buildings; so the worker lays a grid over the plan (worker/sites.ts,
 * walkGridOf): buildings not walked through, streets and paved squares walked by preference, the
 * rest open. From where the party stands, one search over the grid (Dijkstra) gives the way to
 * every place at once: the minutes to each in the list, and the path of a walk, straightened where
 * nothing stands in the way.
 */
import { LocalFrame } from '@worldforge/core/towns/plan';
import { chebXY } from '../../util';

type LL = [number, number];

/** The grid as the worker gives it (SiteInfo.walk). */
export interface WalkGridData {
  cell: number;
  w: number;
  h: number;
  x0: number;
  y0: number;
  data: Uint8Array;
}

/** How much a step costs on each kind of cell (a street or paved square is walked by preference). */
const COST = [1, Infinity, 0.75];
/** How far (cells) a place inside a building looks for the open ground before its door. */
const DOOR_CELLS = 12;

/** The ways from one spot to everywhere in a town. */
export interface WalkField {
  /** Metres from the spot to a place (by the streets, cell by cell), or null if it cannot be reached. */
  metresTo(to: LL): number | null;
  /** The way from the spot to a place (lon/lat, the spot first), straightened; null if it cannot be reached. */
  pathTo(to: LL): LL[] | null;
}

export class WalkGrid {
  private readonly fr: LocalFrame;

  constructor(private readonly g: WalkGridData, origin: { lon: number; lat: number }) {
    this.fr = new LocalFrame(origin.lon, origin.lat);
  }

  private cellOf(p: LL): number {
    const [x, y] = this.fr.fromLL(p[0], p[1]);
    const c = Math.floor((x - this.g.x0) / this.g.cell), r = Math.floor((y - this.g.y0) / this.g.cell);
    return c < 0 || r < 0 || c >= this.g.w || r >= this.g.h ? -1 : r * this.g.w + c;
  }

  private llOf(i: number): LL {
    const { w, cell, x0, y0 } = this.g;
    const c = i % w, r = Math.floor(i / w);
    const [lon, lat] = this.fr.toLL([x0 + (c + 0.5) * cell, y0 + (r + 0.5) * cell]);
    return [lon, lat];
  }

  /**
   * The open cells about a cell (itself, if open), each with the distance to it (m): where a place
   * inside a building may be come at. All of them, not only the nearest, since the nearest may be
   * a courtyard shut in by the houses round it.
   */
  private doors(i: number): [number, number][] {
    const { w, h, data, cell } = this.g;
    if (i < 0) return [];
    if (data[i] !== 1) return [[i, 0]];
    const c0 = i % w, r0 = Math.floor(i / w), out: [number, number][] = [];
    for (let r = r0 - DOOR_CELLS; r <= r0 + DOOR_CELLS; r++) for (let c = c0 - DOOR_CELLS; c <= c0 + DOOR_CELLS; c++) {
      if (r < 0 || c < 0 || r >= h || c >= w || data[r * w + c] === 1) continue;
      out.push([r * w + c, Math.hypot(r - r0, c - c0) * cell]);
    }
    return out;
  }

  /** Whether a straight walk between two cells crosses no building. */
  private clear(a: number, b: number): boolean {
    const { w, data } = this.g;
    const ac = a % w, ar = Math.floor(a / w), bc = b % w, br = Math.floor(b / w);
    const n = chebXY(bc, br, ac, ar) * 2;
    for (let t = 1; t < n; t++) {
      const c = Math.round(ac + ((bc - ac) * t) / n), r = Math.round(ar + ((br - ar) * t) / n);
      if (data[r * w + c] === 1) return false;
    }
    return true;
  }

  /** The ways from a spot to everywhere: one search over the whole grid. */
  from(spot: LL): WalkField | null {
    const { w, h, data, cell } = this.g;
    const starts = this.doors(this.cellOf(spot));
    if (!starts.length) return null;
    const n = w * h, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const heap = new Heap();
    // From every way out of where the party stands, each at its distance.
    for (const [i, m] of starts) {
      dist[i] = m;
      heap.push(m, i);
    }
    const D = Math.SQRT2;
    while (heap.size) {
      const [d, i] = heap.pop();
      if (d > dist[i]) continue;
      const c = i % w, r = (i - c) / w;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= h || cc >= w) continue;
        const j = rr * w + cc, k = COST[data[j]];
        if (k === Infinity) continue;
        // No slipping between two buildings at a corner.
        if (dr && dc && (data[r * w + cc] === 1 || data[rr * w + c] === 1)) continue;
        const nd = d + (dr && dc ? D : 1) * cell * k;
        if (nd < dist[j]) {
          dist[j] = nd;
          prev[j] = i;
          heap.push(nd, j);
        }
      }
    }
    // The real length of a way (its cost is shortened on the streets).
    const len = (cells: number[]) => {
      let m = 0;
      for (let k = 1; k < cells.length; k++) {
        const a = cells[k - 1], b = cells[k];
        m += Math.hypot((a % w) - (b % w), Math.floor(a / w) - Math.floor(b / w)) * cell;
      }
      return m;
    };
    const cellsTo = (to: LL): number[] | null => {
      // The way in that the walk reaches soonest, counting the last steps to the place.
      let e = -1, best = Infinity;
      for (const [i, m] of this.doors(this.cellOf(to))) if (dist[i] + m < best) {
        best = dist[i] + m;
        e = i;
      }
      if (e < 0) return null;
      const out: number[] = [];
      for (let i = e; i >= 0; i = prev[i]) out.push(i);
      return out.reverse();
    };
    // Straightened: from each point, on to the farthest one that can be walked to straight.
    const straighten = (cells: number[]): number[] => {
      if (cells.length <= 2) return cells;
      const out = [cells[0]];
      let i = 0;
      while (i < cells.length - 1) {
        let j = cells.length - 1;
        while (j > i + 1 && !this.clear(cells[i], cells[j])) j--;
        out.push(cells[j]);
        i = j;
      }
      return out;
    };
    return {
      // The length as walked cell by cell: a little over the straightened way, and quick (the list
      // of places asks it of every place at once).
      metresTo: (to) => {
        const cs = cellsTo(to);
        return cs ? len(cs) : null;
      },
      pathTo: (to) => {
        const cs = cellsTo(to);
        if (!cs) return null;
        const pts = straighten(cs).map((i) => this.llOf(i));
        return [spot, ...pts.slice(1, -1), to];
      },
    };
  }
}

/** A binary heap of cells by their cost, least first. */
class Heap {
  private k: number[] = [];
  private v: number[] = [];

  get size(): number {
    return this.v.length;
  }

  push(key: number, val: number): void {
    const k = this.k, v = this.v;
    let i = v.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }

  pop(): [number, number] {
    const k = this.k, v = this.v, top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!, lv = v.pop()!;
    if (v.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < v.length && k[l] < k[m]) m = l;
        if (r < v.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Metres along a way of points (lon/lat), near enough for a town. */
export function lengthOf(points: readonly LL[]): number {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += metresLL(points[i - 1], points[i]);
  return m;
}

/** The point so far along a way (0 its start, 1 its end). */
export function along(points: readonly LL[], f: number): LL {
  if (points.length < 2) return points[0] ?? [0, 0];
  const total = lengthOf(points), want = Math.max(0, Math.min(1, f)) * total;
  let m = 0;
  for (let i = 1; i < points.length; i++) {
    const seg = metresLL(points[i - 1], points[i]);
    if (m + seg >= want && seg > 0) {
      const t = (want - m) / seg;
      return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t];
    }
    m += seg;
  }
  return points[points.length - 1];
}

function metresLL(a: LL, b: LL): number {
  const cos = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * 111320 * cos, (a[1] - b[1]) * 110540);
}
