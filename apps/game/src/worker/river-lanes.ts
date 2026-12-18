/**
 * Boats on the rivers (docs/design/water.md, river passage; from play, 17 December 2026): the towns
 * and cities that stand on a navigable river, and the ways along it between them, for a riverboat's
 * passage from their docks (game/water/voyages.ts). A river is navigable where it is wide enough for a
 * laden boat (`NAV_WIDTH_M`); its system (core gen/rivers.ts, `rid`) is followed down its main stem
 * and up its navigable tributaries, so a boat goes from one town to another by the water between
 * them, downstream with the current, or upstream against it.
 *
 * Made once for a world and kept; each town's lanes found on demand.
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import type { Settlement } from '@worldforge/core/gen/settlements';
import { MinHeap } from '@worldforge/core/gen/heap';
import { kmBetween } from '../util';

/** A way by river from one town to another. */
export interface RiverLane {
  to: string;
  toName: string;
  /** The way along the water (lon/lat, from the town to the other), its length, and how much of it is downstream. */
  pts: [number, number][];
  km: number;
  downKm: number;
}

/** Wide enough for a laden riverboat (m); a town's dock this near the river (km); the farthest a passage goes (km). */
export const NAV_WIDTH_M = 17, ON_RIVER_KM = 6, RIVER_MAX_KM = 400;

interface Graph {
  ll: [number, number][];
  /** Each vertex's edges: the other vertex, km, and whether going that way is downstream. */
  adj: { to: number; km: number; down: boolean }[][];
  towns: { s: Settlement; v: number }[];
}

let forWorld: GeneratedWorld | null = null;
let graphs = new Map<number, Graph>();
let townRid = new Map<string, number>();

function build(w: GeneratedWorld): void {
  forWorld = w;
  graphs = new Map();
  townRid = new Map();
  const byRid = new Map<number, { ll: [number, number][]; adj: Graph['adj']; ends: number[]; feats: number[][] }>();
  for (const f of w.rivers.features) {
    if (f.properties.widthM < NAV_WIDTH_M) continue;
    const rid = f.properties.rid;
    let g = byRid.get(rid);
    if (!g) byRid.set(rid, (g = { ll: [], adj: [], ends: [], feats: [] }));
    const idx: number[] = [];
    for (const c of f.geometry.coordinates) {
      idx.push(g.ll.length);
      g.ll.push([((c[0] + 540) % 360) - 180, c[1]]);
      g.adj.push([]);
    }
    for (let k = 0; k + 1 < idx.length; k++) {
      const a = idx[k], b = idx[k + 1], km = kmBetween(g.ll[a][0], g.ll[a][1], g.ll[b][0], g.ll[b][1]);
      g.adj[a].push({ to: b, km, down: true });
      g.adj[b].push({ to: a, km, down: false });
    }
    g.feats.push(idx);
  }
  // The points of every navigable river, by quarter of a degree, for finding the near ones.
  const BIN = 0.25, bins = new Map<string, [number, number][]>();
  const binOf = (lon: number, lat: number) => `${Math.floor(lon / BIN)},${Math.floor(lat / BIN)}`;
  for (const [rid, g] of byRid) for (let v = 0; v < g.ll.length; v++) {
    const k = binOf(g.ll[v][0], g.ll[v][1]);
    let l = bins.get(k);
    if (!l) bins.set(k, (l = []));
    l.push([rid, v]);
  }
  // And the stretches between them (a downstream to b), by each quarter degree they pass through.
  const segBins = new Map<string, [number, number, number][]>();
  for (const [rid, g] of byRid) for (const idx of g.feats) for (let k = 0; k + 1 < idx.length; k++) {
    const a = g.ll[idx[k]], b = g.ll[idx[k + 1]];
    const x0 = Math.floor(Math.min(a[0], b[0]) / BIN), x1 = Math.floor(Math.max(a[0], b[0]) / BIN), y0 = Math.floor(Math.min(a[1], b[1]) / BIN), y1 = Math.floor(Math.max(a[1], b[1]) / BIN);
    if (x1 - x0 > 8) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let l = segBins.get(`${x},${y}`);
      if (!l) segBins.set(`${x},${y}`, (l = []));
      l.push([rid, idx[k], idx[k + 1]]);
    }
  }
  const around = (lon: number, lat: number, rid: number | null, cb: (rid: number, v: number) => void) => {
    const bx = Math.floor(lon / BIN), by = Math.floor(lat / BIN);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const [r, v] of bins.get(`${bx + dx},${by + dy}`) ?? []) if (rid === null || r === rid) cb(r, v);
  };
  // A river's mouth into another (a tributary's last point) joins the nearest point of the rest of its system.
  for (const [rid, g] of byRid) {
    for (const idx of g.feats) {
      const end = idx[idx.length - 1], start = idx[0], mine = new Set(idx);
      for (const [from, down] of [[end, true], [start, false]] as const) {
        let best = -1, bd = Infinity;
        around(g.ll[from][0], g.ll[from][1], rid, (_r, v) => {
          if (mine.has(v)) return;
          const d = kmBetween(g.ll[from][0], g.ll[from][1], g.ll[v][0], g.ll[v][1]);
          if (d < bd) {
            bd = d;
            best = v;
          }
        });
        if (best >= 0 && bd <= 25 && !g.adj[from].some((e) => e.to === best)) {
          g.adj[from].push({ to: best, km: bd, down });
          g.adj[best].push({ to: from, km: bd, down: !down });
        }
      }
    }
  }
  // The towns and cities on a navigable river: each to its nearest point of one.
  for (const s of w.settlements) {
    if (!s.river || s.deep || s.abandoned || (s.tier !== 'town' && s.tier !== 'city')) continue;
    // The nearest stretch of a navigable river, and the point on it nearest the town (a landing).
    let at: { rid: number; a: number; b: number; t: number; d: number } | null = null;
    const bx = Math.floor(s.lon / BIN), by = Math.floor(s.lat / BIN), cl = Math.cos((s.lat * Math.PI) / 180);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const [rid, a, b] of segBins.get(`${bx + dx},${by + dy}`) ?? []) {
      const g = byRid.get(rid)!, pa = g.ll[a], pb = g.ll[b];
      const vx = (pb[0] - pa[0]) * cl, vy = pb[1] - pa[1], px = (s.lon - pa[0]) * cl, py = s.lat - pa[1], l2 = vx * vx + vy * vy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, (px * vx + py * vy) / l2)) : 0;
      const d = Math.hypot(px - vx * t, py - vy * t) * 111.2;
      if (d <= ON_RIVER_KM && (!at || d < at.d)) at = { rid, a, b, t, d };
    }
    const hit = at as { rid: number; a: number; b: number; t: number; d: number } | null;
    if (!hit) continue;
    const g = byRid.get(hit.rid)!;
    // The landing joined to the stretch's ends: downstream to b, upstream to a.
    const pa = g.ll[hit.a], pb = g.ll[hit.b], v = g.ll.length;
    g.ll.push([pa[0] + (pb[0] - pa[0]) * hit.t, pa[1] + (pb[1] - pa[1]) * hit.t]);
    g.adj.push([]);
    const seg = kmBetween(pa[0], pa[1], pb[0], pb[1]);
    g.adj[v].push({ to: hit.b, km: seg * (1 - hit.t), down: true }, { to: hit.a, km: seg * hit.t, down: false });
    g.adj[hit.b].push({ to: v, km: seg * (1 - hit.t), down: false });
    g.adj[hit.a].push({ to: v, km: seg * hit.t, down: true });
    let gr = graphs.get(hit.rid);
    if (!gr) graphs.set(hit.rid, (gr = { ll: g.ll, adj: g.adj, towns: [] }));
    gr.towns.push({ s, v });
    townRid.set(s.id, hit.rid);
  }
}

/** The ways by river from a town to the others on its river system, within a riverboat's reach (the nearest first). */
export function riverLanesOf(w: GeneratedWorld, fromId: string): RiverLane[] {
  if (forWorld !== w) build(w);
  const rid = townRid.get(fromId);
  const g = rid === undefined ? undefined : graphs.get(rid);
  const me = g?.towns.find((t) => t.s.id === fromId);
  if (!g || !me || g.towns.length < 2) return [];
  const n = g.ll.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), downTo = new Float64Array(n);
  const heap = new MinHeap(256);
  dist[me.v] = 0;
  heap.push(me.v, 0);
  while (heap.size) {
    const u = heap.pop();
    if (heap.lastKey > dist[u]) continue;
    if (dist[u] > RIVER_MAX_KM) break;
    for (const e of g.adj[u]) {
      const d = dist[u] + e.km;
      if (d < dist[e.to]) {
        dist[e.to] = d;
        prev[e.to] = u;
        downTo[e.to] = downTo[u] + (e.down ? e.km : 0);
        heap.push(e.to, d);
      }
    }
  }
  const out: RiverLane[] = [];
  for (const t of g.towns) {
    if (t.s.id === fromId || !(dist[t.v] <= RIVER_MAX_KM) || dist[t.v] < 3) continue;
    const pts: [number, number][] = [];
    for (let v = t.v; v >= 0; v = prev[v]) pts.push(g.ll[v]);
    pts.reverse();
    const all: [number, number][] = [[me.s.lon, me.s.lat], ...pts, [t.s.lon, t.s.lat]];
    out.push({ to: t.s.id, toName: t.s.name ?? t.s.id, pts: all, km: Math.round(dist[t.v]), downKm: Math.round(downTo[t.v]) });
  }
  return out.sort((a, b) => a.km - b.km).slice(0, 6);
}
