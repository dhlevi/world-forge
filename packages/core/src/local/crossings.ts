/**
 * River crossings off the roads (docs/design/water.md, W3): the makeshift ways over rivers that
 * the folk of a settlement keep within a walk of it, where no road crosses, and here and there in
 * the remote wild a fallen tree over a small river. Roads bridge rivers already (gen/settlements.ts,
 * local/chunk.ts), and a river through a town is bridged on its plan (towns/city.ts).
 *
 * - **Footbridge:** planks over trestles across a narrow river (half-width up to 8 m).
 * - **Bridge:** a timber bridge across a broader one (up to 25 m), near a town or a city only;
 *   near a village, a broader river has a ferry instead.
 * - **Ferry:** a landing on each bank, a flat boat and a bell on a post to call the ferryman, across
 *   a wide river (up to 150 m; a village's up to 80 m). A fee to cross (game/water/ferries.ts).
 * - **Fallen log:** a tree come down across a small river (up to 10 m), only far from any settlement.
 *
 * Crossings are found along each river's segments every half kilometre, each chance kept or not by
 * a hash of its place, so the same world always has the same ones, wherever they are looked for.
 * Proposed numbers, to tune in play.
 */
import { DMath } from '../dmath';
import { hash32 } from '../gen/rng';
import type { RiverIndex } from '../gen/river-index';
import type { Settlement, Tier } from '../gen/settlements';

export type CrossingKind = 'footbridge' | 'bridge' | 'ferry' | 'log';

export interface Crossing {
  /** Stable for a world: the river segment and the place along it. */
  id: number;
  kind: CrossingKind;
  lon: number;
  lat: number;
  /** The river's half-width there (m). */
  halfM: number;
  /** The way across (a unit vector, metres east and north). */
  nx: number;
  ny: number;
  /** The settlement whose folk keep it (none for a fallen log). */
  near: string | null;
}

/** What the crossings need of the world (local/chunk.ts LocalWorld gives them). */
export interface CrossingHost {
  readonly rivers: RiverIndex | null;
  readonly seed: number;
  /** The settlements in a 1° block. */
  sitesInBlock(bx: number, by: number): Settlement[];
  /** Whether a road (not a track) passes within `m` metres. */
  roadNear(lon: number, lat: number, m: number): boolean;
  /** Sea or lake. */
  isWater(lon: number, lat: number): boolean;
}

/** Chances are looked for this far apart along a river (m). */
const SPACING_M = 500;
/** How far out from a settlement its folk keep crossings (m), and the chance of one at each place by it (falling off to none at the edge). */
const REACH_M: Record<Tier, number> = { city: 9000, town: 6000, village: 3500 };
const CHANCE: Record<Tier, number> = { city: 0.25, town: 0.2, village: 0.2 };
/** No makeshift crossing within this of a road (it has its bridge). */
const ROAD_CLEAR_M = 1500;
/** Wild beyond this from any settlement (m): only fallen logs there, by this chance at a place. */
const REMOTE_M = 12000, LOG_CHANCE = 0.02;
/** The widest river (half-width, m) for each kind. */
export const FOOTBRIDGE_HALF_M = 8, BRIDGE_HALF_M = 25, FERRY_HALF_M = 150, VILLAGE_FERRY_HALF_M = 80, LOG_HALF_M = 10;

const M_PER_DEG = (Math.PI * 6371000) / 180;
const DEG = Math.PI / 180;

export class Crossings {
  private bySeg = new Map<number, Crossing[]>();
  private w = new Float64Array(2);

  constructor(private host: CrossingHost) {}

  /** The crossings within `m` metres of a point. */
  near(lon: number, lat: number, m: number): Crossing[] {
    const rv = this.host.rivers;
    if (!rv) return [];
    // A river's course wanders from its segments by its meanders: look that much further.
    const pad = m + 3000;
    const dLat = pad / M_PER_DEG, dLon = Math.min(180, dLat / Math.max(0.02, DMath.cos(lat * DEG)));
    const segs: number[] = [];
    rv.query(lon - dLon, lat - dLat, lon + dLon, lat + dLat, (s) => segs.push(s));
    const out: Crossing[] = [];
    const mLon = M_PER_DEG * DMath.cos(lat * DEG);
    for (const s of segs.sort((a, b) => a - b)) {
      for (const c of this.ofSeg(s)) {
        let dx = c.lon - lon;
        dx -= Math.round(dx / 360) * 360;
        const ex = dx * mLon, ey = (c.lat - lat) * M_PER_DEG;
        if (ex * ex + ey * ey <= m * m) out.push(c);
      }
    }
    return out;
  }

  /** The crossings along one river segment (cached). */
  private ofSeg(s: number): Crossing[] {
    const hit = this.bySeg.get(s);
    if (hit) return hit;
    const out: Crossing[] = [];
    const rv = this.host.rivers!, g = rv.seg, o = s * 7;
    const ax = g[o], ay = g[o + 1], bx = g[o + 2], by = g[o + 3];
    const cl = DMath.cos(((ay + by) / 2) * DEG);
    const len = DMath.hypot2((bx - ax) * cl * M_PER_DEG, (by - ay) * M_PER_DEG);
    const n = Math.floor(len / SPACING_M);
    for (let j = 0; j < n; j++) {
      const id = s * 64 + j;
      const roll = hash32(this.host.seed ^ Math.imul(id + 1, 0x9e3779b1) ^ 0x5bd1e995) / 4294967296;
      // Cheap first: a chance that could come to nothing anywhere is not worth the looking.
      if (roll >= CHANCE.city) continue;
      const t = (j + 0.5) / n;
      if (Math.min(g[o + 4], g[o + 5]) > FERRY_HALF_M) continue;
      // Where the river runs in fact (its meanders): who lives near is reckoned from there.
      const q = this.onRiver(ax + (bx - ax) * t, ay + (by - ay) * t);
      const hit2 = rv.nearest(q[0], q[1], 40);
      if (!hit2 || hit2.bankM > -0.5 * hit2.halfM) continue;
      const c = this.decide(id, roll, hit2.halfM, q[0], q[1]);
      if (!c || this.host.isWater(q[0], q[1])) continue;
      // The way across: of a dozen bearings, the one that reaches dry land soonest both ways.
      const r = hit2.halfM + 10, qm = M_PER_DEG * DMath.cos(q[1] * DEG);
      let bestA = 0, bestV = -Infinity;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI, ex = DMath.cos(a) * r, ey = DMath.sin(a) * r;
        const f = (sg: number) => rv.nearest(q[0] + (sg * ex) / qm, q[1] + (sg * ey) / M_PER_DEG, 4 * r)?.bankM ?? 4 * r;
        const v = f(1) + f(-1);
        if (v > bestV) {
          bestV = v;
          bestA = a;
        }
      }
      out.push({ ...c, lon: q[0], lat: q[1], halfM: hit2.halfM, nx: DMath.cos(bestA), ny: DMath.sin(bestA) });
    }
    this.bySeg.set(s, out);
    if (this.bySeg.size > 50000) this.bySeg.clear();
    return out;
  }

  /** Whether a chance comes to a crossing, and of what kind, by who lives near (null: none). */
  private decide(id: number, roll: number, half: number, lon: number, lat: number): Omit<Crossing, 'lon' | 'lat' | 'nx' | 'ny'> | null {
    // The nearest settlement, by how near it is for its size.
    let best: Settlement | null = null, bestF = Infinity, nearestM = Infinity;
    const mLon = M_PER_DEG * DMath.cos(lat * DEG);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const st of this.host.sitesInBlock(Math.floor(lon) + dx, Math.floor(lat) + dy)) {
        let ddx = st.lon - lon;
        ddx -= Math.round(ddx / 360) * 360;
        const d = DMath.hypot2(ddx * mLon, (st.lat - lat) * M_PER_DEG);
        nearestM = Math.min(nearestM, d);
        const f = d / REACH_M[st.tier];
        // Within its plan, the plan's own streets and bridges serve.
        if (d > st.radiusM && f < bestF) {
          bestF = f;
          best = st;
        }
        if (d <= st.radiusM) return null;
      }
    }
    if (best && bestF < 1) {
      if (roll >= CHANCE[best.tier] * (1 - bestF)) return null;
      if (this.host.roadNear(lon, lat, ROAD_CLEAR_M)) return null;
      const big = best.tier !== 'village';
      const kind: CrossingKind | null = half <= FOOTBRIDGE_HALF_M ? 'footbridge' : half <= BRIDGE_HALF_M && big ? 'bridge'
        : half <= (big ? FERRY_HALF_M : VILLAGE_FERRY_HALF_M) ? 'ferry' : null;
      return kind ? { id, kind, halfM: half, near: best.name ?? null } : null;
    }
    if (nearestM > REMOTE_M && half <= LOG_HALF_M && roll < LOG_CHANCE) return { id, kind: 'log', halfM: half, near: null };
    return null;
  }

  /** The point whose meandered place is a point of a river's segment (the meander's warp undone). */
  private onRiver(lon: number, lat: number): [number, number] {
    const rv = this.host.rivers!;
    let qLon = lon, qLat = lat;
    // Damped, as the warp can bend faster than the iteration would follow undamped.
    for (let k = 0; k < 12; k++) {
      rv.warp(qLon, qLat, 0, this.w);
      const cq = Math.max(0.02, DMath.cos(qLat * DEG));
      qLon += 0.6 * (lon - (qLon + this.w[0] / (M_PER_DEG * cq)));
      qLat += 0.6 * (lat - (qLat + this.w[1] / M_PER_DEG));
    }
    return [qLon, qLat];
  }
}

/** A crossing's name for the player. */
export function crossingName(c: Pick<Crossing, 'kind'>): string {
  return c.kind === 'footbridge' ? 'a footbridge' : c.kind === 'bridge' ? 'a timber bridge' : c.kind === 'ferry' ? 'a ferry' : 'a fallen tree across the river';
}
