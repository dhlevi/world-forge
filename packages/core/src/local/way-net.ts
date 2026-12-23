/**
 * The roads and tracks as ways one can follow (from play, 23 December 2026; apps/game docs/design/navigation.md, Following a
 * road): where they meet, where each arm of a fork leads and how far, the line of a way from here to the next fork or settlement,
 * and the fingerposts that stand at the forks and at the edges of settlements.
 *
 * The world's roads (gen/settlements.ts) are stretches between towns and junctions, a town's id or a shared point at each end; a
 * village's track (towns/manager.ts) runs from the village to the nearest road (joining it part of the way along), or to another
 * settlement. Tracks are known only by the 1° blocks looked at, so what lies far off is found by the roads alone.
 */
import { DMath } from '../dmath';
import { distKm } from '../gen/grid';
import type { RoadFeature, Settlement } from '../gen/settlements';
import type { LocalWorld } from './chunk';
import { ROAD_W, TILE_M, TRACK_DEG } from './chunk-shared';

type LL = [number, number];

/** A way: a stretch of road, or a track. */
class Way {
  private kms: Float64Array | null = null;

  /** `a` and `b`: what its ends come to: a settlement's id, or a point where ways meet. */
  constructor(readonly id: string, readonly cls: string, readonly pts: LL[], readonly a: string, readonly b: string) {}

  /** How far along it each point is (km; worked out when first asked: the world has a great many roads). */
  get km(): Float64Array {
    if (this.kms) return this.kms;
    const p = this.pts, k = new Float64Array(p.length);
    for (let i = 1; i < p.length; i++) k[i] = k[i - 1] + distKm(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]);
    return (this.kms = k);
  }
  get len(): number {
    return this.km[this.pts.length - 1];
  }
}
/** The ways are found by squares of so much of a degree. */
const BIN = 4;
const bin = (x: number, y: number) => (x + 2000) * 4000 + y + 1000;
/** A track that joins a road part of the way along it. */
interface Join {
  node: string;
  km: number;
  track: Way;
}

/** Somewhere an arm leads. */
export interface ArmPlace {
  id: string;
  name: string;
  tier: string;
  km: number;
}
/** One way out of a place: which way it sets off, and what is along it (the nearest place, then the nearest town, then the nearest city). */
export interface Arm {
  /** The way and the direction along it, for `follow`. */
  way: string;
  dir: 1 | -1;
  from: number;
  cls: string;
  /** The way it sets off: a unit vector, east and north. */
  ex: number;
  ny: number;
  places: ArmPlace[];
}
/** What the ways are where one stands. */
export interface WaysHere {
  /** A fork, the edge of a settlement, or somewhere along a way. */
  at: 'fork' | 'settlement' | 'way';
  site?: { id: string; name: string; tier: string };
  lon: number;
  lat: number;
  arms: Arm[];
}
/** A way followed: its line, what is passed (km along it), and what it comes to. */
export interface Followed {
  pts: LL[];
  km: number;
  passed: { km: number; text: string }[];
  end: { kind: 'fork' | 'settlement' | 'end'; site?: { id: string; name: string; tier: string; lon: number; lat: number } };
  /** The stretch it came in by, to tell the way back. */
  last: { way: string; dir: 1 | -1 };
}
/** A fingerpost: its tile, and its arms. */
export interface SignPost {
  x: number;
  y: number;
  arms: { ex: number; ny: number; places: ArmPlace[] }[];
}

/** So far along the roads an arm's places are looked for (km). */
const LOOK_KM = 500, VILLAGES_KM = 30;
/** This near a fork or a way's end, one is at it (km); and this near a way, on it. */
const AT_KM = 0.13, ON_KM = 0.3;
/** How far out from the edge of a settlement its fingerpost stands (km). */
const OUT_KM = 0.04;
const M_LAT = 110540, RAD = Math.PI / 180;
const wrap = (lon: number) => (lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon);
const mLon = (lat: number) => 111320 * DMath.cos(lat * RAD);

export class WayNet {
  private ways = new Map<string, Way>();
  /** The ways that end at a settlement or a junction. */
  private ends = new Map<string, { way: Way; end: 'a' | 'b' }[]>();
  private joins = new Map<string, Join[]>();
  private joinAt = new Map<string, { road: Way; km: number }>();
  private bins = new Map<number, Way[]>();
  private blocks = new Set<string>();
  private sites = new Map<string, Settlement>();
  private posts = new Map<string, SignPost[]>();

  constructor(private readonly lw: LocalWorld) {
    for (const s of lw.world.settlements) this.sites.set(s.id, s);
    lw.world.roads.features.forEach((f, i) => this.add(`r${i}`, f));
  }

  private add(id: string, f: RoadFeature): Way {
    const pts = f.geometry.coordinates as LL[];
    const node = (p: LL) => `@${wrap(p[0]).toFixed(6)},${p[1].toFixed(6)}`;
    const w = new Way(id, f.properties.cls, pts, f.properties.a || node(pts[0]), f.properties.b || node(pts[pts.length - 1]));
    this.ways.set(id, w);
    for (const end of ['a', 'b'] as const) {
      const l = this.ends.get(w[end]);
      if (l) l.push({ way: w, end });
      else this.ends.set(w[end], [{ way: w, end }]);
    }
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      for (let y = Math.floor(Math.min(ay, by) * BIN); y <= Math.floor(Math.max(ay, by) * BIN); y++) for (let x = Math.floor(Math.min(ax, bx) * BIN); x <= Math.floor(Math.max(ax, bx) * BIN); x++) {
        const k = bin(x, y), l = this.bins.get(k);
        if (!l) this.bins.set(k, [w]);
        else if (l[l.length - 1] !== w) l.push(w);
      }
    }
    return w;
  }

  /** The tracks of the blocks about a place, and where each joins a road. */
  private about(lon: number, lat: number, deg = TRACK_DEG): void {
    for (const [bx, by] of this.lw.trackBlocks(lon, lat, deg)) {
      const k = `${bx},${by}`;
      if (this.blocks.has(k)) continue;
      this.blocks.add(k);
      const blk = this.lw.towns.blockAt(bx, by);
      for (const v of blk.villages) this.sites.set(v.id, v);
      blk.tracks.forEach((f, i) => {
        const c = f.geometry.coordinates, end = c[c.length - 1];
        // (Found before it is added, or it would join itself.)
        const at = f.properties.b ? null : this.nearest(end[0], end[1], 0.2, true);
        const t = this.add(`t${k}:${i}`, f);
        if (!at) return;
        const j: Join = { node: t.b, km: at.km, track: t }, l = this.joins.get(at.way.id);
        if (l) l.push(j);
        else this.joins.set(at.way.id, [j]);
        this.joinAt.set(t.b, { road: at.way, km: at.km });
      });
    }
  }

  /** The nearest way to a point, and how far along it. */
  private nearest(lon: number, lat: number, within: number, roads = false): { way: Way; km: number; off: number } | null {
    const mx = mLon(lat), r = within * 1000;
    let best: { way: Way; km: number; off: number } | null = null, bd = r * r;
    const dLat = within / 110, dLon = r / mx;
    for (const way of this.waysIn(lon - dLon, lat - dLat, lon + dLon, lat + dLat)) {
      if (roads && !way.id.startsWith('r')) continue;
      for (let i = 0; i + 1 < way.pts.length; i++) {
        const [ax, ay] = way.pts[i], [bx, by] = way.pts[i + 1];
        if (Math.max(ay, by) < lat - dLat || Math.min(ay, by) > lat + dLat || Math.max(ax, bx) < lon - dLon || Math.min(ax, bx) > lon + dLon) continue;
        const px = (ax - lon) * mx, py = (ay - lat) * M_LAT, vx = (bx - ax) * mx, vy = (by - ay) * M_LAT, l2 = vx * vx + vy * vy;
        const t = l2 ? Math.max(0, Math.min(1, -(px * vx + py * vy) / l2)) : 0, dx = px + vx * t, dy = py + vy * t, d = dx * dx + dy * dy;
        if (d < bd) [best, bd] = [{ way, km: way.km[i] + (way.km[i + 1] - way.km[i]) * t, off: DMath.hypot2(dx, dy) / 1000 }, d];
      }
    }
    return best;
  }

  /** The ways that may pass through a box. */
  private waysIn(west: number, south: number, east: number, north: number): Set<Way> {
    const out = new Set<Way>();
    for (let y = Math.floor(south * BIN); y <= Math.floor(north * BIN); y++) for (let x = Math.floor(west * BIN); x <= Math.floor(east * BIN); x++) for (const w of this.bins.get(bin(x, y)) ?? []) out.add(w);
    return out;
  }

  /** The point so far along a way (km). */
  private pointAt(w: Way, km: number): LL {
    let i = 0;
    while (i + 2 < w.pts.length && w.km[i + 1] < km) i++;
    const d = w.km[i + 1] - w.km[i], t = d ? Math.max(0, Math.min(1, (km - w.km[i]) / d)) : 0;
    return [w.pts[i][0] + (w.pts[i + 1][0] - w.pts[i][0]) * t, w.pts[i][1] + (w.pts[i + 1][1] - w.pts[i][1]) * t];
  }

  private place(id: string, km: number): ArmPlace | null {
    const s = this.sites.get(id);
    return s && !s.abandoned && s.kind !== 'abandoned' ? { id, name: s.name ?? id, tier: s.tier, km: Math.round(km * 10) / 10 } : null;
  }

  private arm(way: Way, dir: 1 | -1, from: number): Omit<Arm, 'places'> {
    const p = this.pointAt(way, from), q = this.pointAt(way, Math.max(0, Math.min(way.len, from + dir * Math.min(0.06, way.len / 2))));
    const x = (q[0] - p[0]) * mLon(p[1]), y = (q[1] - p[1]) * M_LAT, l = DMath.hypot2(x, y) || 1;
    return { way: way.id, dir, from, cls: way.cls, ex: x / l, ny: y / l };
  }

  /** The arms of a point where ways meet: of a junction, a settlement, or where a track joins a road. */
  private armsOf(node: string): Omit<Arm, 'places'>[] {
    const out = (this.ends.get(node) ?? []).map(({ way, end }) => this.arm(way, end === 'a' ? 1 : -1, end === 'a' ? 0 : way.len));
    const j = this.joinAt.get(node);
    if (j) out.push(...this.along(j.road, j.km));
    return out;
  }

  /** Both ways along a way, less an end one already stands at. */
  private along(way: Way, km: number): Omit<Arm, 'places'>[] {
    return [...(km < way.len - 0.01 ? [this.arm(way, 1, km)] : []), ...(km > 0.01 ? [this.arm(way, -1, km)] : [])];
  }

  /**
   * What each arm leads to: the settlements reached soonest by it rather than by another. The nearest place first; then the nearest
   * town or city, and the nearest city, beyond it.
   */
  private lead(arms: Omit<Arm, 'places'>[], here?: string): Arm[] {
    const heap: { km: number; arm: number; node: string }[] = [], done = new Set<string>(here ? [here] : []), found: ArmPlace[][] = arms.map(() => []);
    const push = (km: number, arm: number, node: string) => {
      if (km <= LOOK_KM && !done.has(node)) heap.push({ km, arm, node });
    };
    const run = (way: Way, from: number, dir: 1 | -1, km: number, arm: number) => {
      if (km <= VILLAGES_KM) for (const j of this.joins.get(way.id) ?? []) if (km + Math.abs(j.km - from) <= VILLAGES_KM && (j.km - from) * dir > 0.02) push(km + Math.abs(j.km - from), arm, j.node);
      push(km + (dir > 0 ? way.len - from : from), arm, dir > 0 ? way.b : way.a);
    };
    arms.forEach((a, i) => run(this.ways.get(a.way)!, a.from, a.dir, 0, i));
    while (heap.length && done.size < 400) {
      let m = 0;
      for (let i = 1; i < heap.length; i++) if (heap[i].km < heap[m].km) m = i;
      const { km, arm, node } = heap[m];
      heap[m] = heap[heap.length - 1];
      heap.pop();
      if (done.has(node)) continue;
      done.add(node);
      const p = this.place(node, km);
      // (Villages only as far off as their blocks are surely known: what a post says must not hang on where one has been.)
      if (p && (p.tier !== 'village' || km <= VILLAGES_KM)) found[arm].push(p);
      for (const { way, end } of this.ends.get(node) ?? []) if (way.id.startsWith('r') || km <= VILLAGES_KM) run(way, end === 'a' ? 0 : way.len, end === 'a' ? 1 : -1, km, arm);
      // Where a track joins a road, the road both ways; its other tracks are found from it.
      const j = this.joinAt.get(node);
      if (j) {
        run(j.road, j.km, 1, km, arm);
        run(j.road, j.km, -1, km, arm);
      }
    }
    return arms.map((a, i) => {
      const l = found[i], out: ArmPlace[] = [];
      for (const p of [l[0], l.find((q) => q.tier !== 'village'), l.find((q) => q.tier === 'city')]) if (p && !out.includes(p)) out.push(p);
      return { ...a, places: out };
    });
  }

  /** The ways from where one stands: at a fork, by or in a settlement, or along a way; null with none within reach. */
  here(lon: number, lat: number): WaysHere | null {
    this.about(lon, lat);
    let site: Settlement | null = null, sd = Infinity;
    for (const s of this.near(lon, lat)) {
      const d = distKm(lon, lat, s.lon, s.lat) - s.radiusM / 1000;
      if (d < 0.2 && d < sd && this.ends.has(s.id)) [site, sd] = [s, d];
    }
    if (site) return { at: 'settlement', site: { id: site.id, name: site.name ?? site.id, tier: site.tier }, lon: site.lon, lat: site.lat, arms: this.lead(this.armsOf(site.id), site.id) };
    const n = this.nearest(lon, lat, ON_KM);
    if (!n) return null;
    // A fork close by: an end of the way where others meet it, or a track joining it.
    let node: string | null = null, nd = AT_KM;
    for (const [id, km] of [[n.way.a, 0], [n.way.b, n.way.len], ...(this.joins.get(n.way.id) ?? []).map((j) => [j.node, j.km] as const)] as [string, number][]) {
      const d = Math.abs(km - n.km);
      if (d < nd && !this.sites.has(id) && this.armsOf(id).length > 1) [node, nd] = [id, d];
    }
    if (node) {
      const at = this.at(node);
      return { at: 'fork', lon: at[0], lat: at[1], arms: this.lead(this.armsOf(node), node) };
    }
    const p = this.pointAt(n.way, n.km);
    return { at: 'way', lon: p[0], lat: p[1], arms: this.lead(this.along(n.way, n.km)) };
  }

  private at(node: string): LL {
    const e = this.ends.get(node)![0];
    return e.end === 'a' ? e.way.pts[0] : e.way.pts[e.way.pts.length - 1];
  }

  private near(lon: number, lat: number): Settlement[] {
    const out: Settlement[] = [];
    for (let by = Math.floor(lat - 0.1); by <= Math.floor(lat + 0.1); by++) for (let bx = Math.floor(lon - 0.1); bx <= Math.floor(lon + 0.1); bx++) out.push(...this.lw.blockSites(bx, by));
    return out.filter((s) => !s.deep);
  }

  /**
   * A way followed from an arm: on past the tracks that leave a road and past any point with only one way on, until a fork of
   * roads, a settlement, or its end. (Along a track, any joining of ways is a fork.)
   */
  follow(id: string, dir: 1 | -1, from: number): Followed | null {
    let way = this.ways.get(id);
    if (!way) return null;
    const pts: LL[] = [], passed: Followed['passed'] = [];
    let km = 0;
    for (let n = 0; n < 40; n++) {
      const w: Way = way, to = dir > 0 ? w.len : 0;
      pts.push(this.pointAt(w, from));
      const idx = w.pts.map((_, i) => i).filter((i) => (dir > 0 ? w.km[i] > from : w.km[i] < from));
      if (dir < 0) idx.reverse();
      for (const i of idx) pts.push(w.pts[i]);
      // The tracks that leave it, as its villages' blocks are known.
      for (const i of idx) this.about(w.pts[i][0], w.pts[i][1], 0.02);
      for (const j of [...(this.joins.get(w.id) ?? [])].sort((a, b) => (a.km - b.km) * dir)) {
        if ((j.km - from) * dir < 0.05) continue;
        const s = this.place(j.track.a, 0), a = this.arm(j.track, -1, j.track.len);
        if (s) passed.push({ km: km + Math.abs(j.km - from), text: `A track leaves the road to the ${windOf(a.ex, a.ny)}, for ${s.name}, ${kmWords(j.track.len)} off.` });
      }
      km += Math.abs(to - from);
      const node = dir > 0 ? w.b : w.a, s = this.sites.get(node);
      if (s) return { pts, km, passed, last: { way: w.id, dir }, end: { kind: 'settlement', site: { id: s.id, name: s.name ?? s.id, tier: s.tier, lon: s.lon, lat: s.lat } } };
      const on = this.armsOf(node).filter((a) => a.way !== w.id);
      if (!on.length) return { pts, km, passed, last: { way: w.id, dir }, end: { kind: 'end' } };
      if (on.length > 1) return { pts, km, passed, last: { way: w.id, dir }, end: { kind: 'fork' } };
      way = this.ways.get(on[0].way)!;
      dir = on[0].dir;
      from = on[0].from;
    }
    return { pts, km, passed, last: { way: way.id, dir }, end: { kind: 'end' } };
  }

  // ---- Fingerposts ----------------------------------------------------------------------------

  /** The fingerposts that stand in a box of tiles: at each fork, and by each way where it leaves a settlement. */
  postsIn(x0: number, y0: number, x1: number, y1: number): SignPost[] {
    const a = this.lw.tileLL(x0 - 20, y1 + 20), b = this.lw.tileLL(x1 + 20, y0 - 20), out: SignPost[] = [];
    this.about((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const nodes = new Set<string>(), edges: { way: Way; km: number }[] = [];
    const inside = (p: LL) => p[0] >= a[0] && p[0] <= b[0] && p[1] >= a[1] && p[1] <= b[1];
    for (const way of this.waysIn(a[0], a[1], b[0], b[1])) {
      for (const end of ['a', 'b'] as const) {
        const node = way[end];
        if (this.sites.has(node)) {
          const km = Math.min(OUT_KM, way.len / 2), at = end === 'a' ? km : way.len - km;
          if (inside(this.pointAt(way, at))) edges.push({ way, km: at });
        } else if (inside(end === 'a' ? way.pts[0] : way.pts[way.pts.length - 1])) nodes.add(node);
      }
    }
    for (const node of [...nodes].sort()) {
      const arms = this.armsOf(node);
      if (arms.length > 2) out.push(this.post(node, this.at(node), arms));
    }
    for (const e of edges) out.push(this.post(`${e.way.id}:${e.km.toFixed(3)}`, this.pointAt(e.way, e.km), this.along(e.way, e.km)));
    return out.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && p.arms.some((r) => r.places.length)).sort((p, q) => p.x - q.x || p.y - q.y || p.arms.length - q.arms.length);
  }

  /** A post in the widest gap between the arms, clear of their verges. */
  private post(key: string, at: LL, bare: Omit<Arm, 'places'>[]): SignPost {
    const had = this.posts.get(key);
    if (had) return had[0];
    this.about(at[0], at[1]);
    const arms = this.lead(bare), turn = arms.map((a) => DMath.atan2(a.ny, a.ex)).sort((p, q) => p - q);
    let gap = 0, mid = 0;
    turn.forEach((t, i) => {
      const next = i + 1 < turn.length ? turn[i + 1] : turn[0] + 2 * Math.PI;
      if (next - t > gap + 1e-9) [gap, mid] = [next - t, (t + next) / 2];
    });
    const hw = Math.max(...arms.map((a) => (ROAD_W[a.cls] ?? 3.5) / 2)) + 1.5, d = Math.min(14, hw / Math.max(0.2, DMath.sin(Math.min(Math.PI / 2, gap / 2))));
    const p = this.lw.frame.fromLL(at[0], at[1]);
    const post = { x: Math.floor((p[0] + DMath.cos(mid) * d) / TILE_M), y: Math.floor(-(p[1] + DMath.sin(mid) * d) / TILE_M), arms: arms.map(({ ex, ny, places }) => ({ ex, ny, places })) };
    if (this.posts.size > 4000) this.posts.clear();
    this.posts.set(key, [post]);
    return post;
  }
}

const WINDS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
/** A direction in words (east and north positive). */
export const windOf = (ex: number, ny: number): string => WINDS[(Math.round(DMath.atan2(ny, ex) / (Math.PI / 4)) + 8) % 8];
/** A distance as a fingerpost gives it. */
export const kmWords = (km: number): string => (km < 0.95 ? `${Math.max(1, Math.round(km * 10)) * 100} m` : km < 9.95 ? `${Math.round(km * 10) / 10} km` : `${Math.round(km)} km`);
