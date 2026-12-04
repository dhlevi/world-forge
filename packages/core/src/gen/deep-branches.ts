/**
 * The branches of the deep's tunnels (docs/design/underworld.md, U9): at some stopping places a
 * side passage leads off, a kilometre or two, to a place of its own, as a village or a ruin lies off
 * a road on the land:
 *
 * - **Hamlets of the deep**: small settlements of a realm's people (20 to 150 folk), a few to each
 *   city, one at most on each tunnel out of it, within 90 km of it, thinning further off:
 *   mushroom farmers, cave fishers by a lake or a sea, miners in the lower deep or under the dwarven
 *   halls, or a waystation with a bed and a meal.
 * - **Places to explore**: a crystal cave, a mushroom forest, a lake shore, a fallen outpost, a
 *   beast's den, a maze of passages.
 * - **Dead ends**: a side passage that goes nowhere much (a chamber at its end).
 *
 * A pure function of the Underworld (as the waypoints are: gen/deep-ways.ts), so no world changes:
 * the same tunnel always has the same branches. A branch leaves its stop on the left of the way
 * from the tunnel's first end (`a`); a waypoint's chamber lies on the right (local/deep.ts).
 */
import { hashString, mulberry32 } from './rng';
import type { DeepNode, DeepTunnel, Underworld } from './underworld';
import { CULTURES } from '../names/cultures';
import { DMath } from '../dmath';

export type BranchKind = 'hamlet' | 'crystal' | 'mushroom' | 'shore' | 'outpost' | 'den' | 'maze' | 'dead';
/** What a hamlet lives by. */
export type HamletTrade = 'farm' | 'fish' | 'mine' | 'rest';

export interface DeepBranch {
  /** Its id: the place of the local map it leads to ("deepb12s3": off the third stop of the twelfth tunnel). */
  id: string;
  ti: number;
  k: number;
  kind: BranchKind;
  /** Its name in words ("Glow Caps", "the Glittering Grotto"; a dead end: "a side passage"). */
  name: string;
  /** What it is, in words ("a hamlet of mushroom farmers", "a crystal cave"). */
  note: string;
  /** How long the side passage is (km), and where its place lies (lon/lat) and at what level. */
  km: number;
  lon: number;
  lat: number;
  /** The side passage's heading from the stop (east and north, a unit). */
  dir: [number, number];
  /** A hamlet's people (a culture index), realm (index into the realms), trade and numbers. */
  people?: number;
  realm?: number;
  trade?: HamletTrade;
  population?: number;
}

/** How far from a city of the deep hamlets are found along its tunnels (km), and the most to a tunnel's end. */
export const HAMLET_KM = 90;
const HAMLETS_AT_END = 1;
/** The chance of a branch to some other place at a stop, away from the hamlets. */
const BRANCH_CHANCE = 0.12;

/** How many stretches a tunnel is cut into (as local/deep.ts tunnelParts: one stop every 8 km or so). */
const partsOf = (t: DeepTunnel) => Math.max(1, Math.round(t.km / 8));

const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length];

/** The point a share `f` of the way along a tunnel's line, and its heading there (east and north, a unit). */
function along(t: DeepTunnel, f: number): { lon: number; lat: number; dir: [number, number] } {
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

const PRE = ['Glow', 'Spore', 'Black', 'Grey', 'Still', 'Drip', 'Cold', 'Pale', 'Echo', 'Moss', 'Ember', 'Silt', 'Lantern', 'Deep', 'Low', 'Hush'];
const SUF: Record<HamletTrade, string[]> = {
  farm: ['Caps', 'Hollow', 'Beds', 'Mossfield', 'Stalks'],
  fish: ['Mere', 'Pool', 'Water', 'Landing', 'Shallows'],
  mine: ['Cut', 'Vein', 'Delving', 'Pit', 'Seam'],
  rest: ['Rest', 'Hearth', 'Lamp', 'Stop', 'Fire'],
};
const TRADE_WORDS: Record<HamletTrade, string> = { farm: 'mushroom farmers', fish: 'cave fishers', mine: 'miners', rest: 'a waystation' };

const PLACES: Record<Exclude<BranchKind, 'hamlet'>, { note: string; names: string[] }> = {
  crystal: { note: 'a crystal cave', names: ['the Glittering Grotto', 'the Crystal Hollow', 'the Shining Gallery', 'the Prism Cave', 'the Hall of Spears', 'the Frost-Glass Cave'] },
  mushroom: { note: 'a mushroom forest', names: ['the Stalk Wood', 'the Cap Forest', 'the Spore Groves', 'the Glowing Wood', 'the Tall Caps', 'the Mycelium Deeps'] },
  shore: { note: 'a lake shore', names: ['the Still Water', 'the Black Mere', 'the Drowned Hall', 'the Silent Shore', 'the Dripping Lake', 'the Mirror Pool'] },
  outpost: { note: 'a fallen outpost', names: ['the Broken Watch', 'the Empty Hold', 'the Old Waystation', 'the Fallen Gate', 'the Silent Outpost', 'the Burnt Hall'] },
  den: { note: "a beast's den", names: ['the Gnawed Cave', 'the Bone Hollow', 'the Den', 'the Lair Below', 'the Stinking Cave', 'the Webbed Hollow'] },
  maze: { note: 'a maze of passages', names: ['the Tangle', 'the Warrens', 'the Knot', 'the Labyrinth Below', 'the Hundred Ways', 'the Winding Dark'] },
  dead: { note: 'a side passage', names: ['a side passage'] },
};

const cache = new WeakMap<Underworld, Map<number, DeepBranch[]>>();

/** What a hamlet near a cavern lives by: fishing by water, mining in the lower deep or under the dwarven halls, else farming caps or keeping a waystation. */
function tradeNear(n: DeepNode, tier: number, r: () => number): HamletTrade {
  const x = r();
  if ((n.kind === 'lake' || n.kind === 'sea') && x < 0.6) return 'fish';
  if ((tier === 1 || n.kind === 'hall' || n.kind === 'chasm') && x < 0.5) return 'mine';
  return x < 0.75 ? 'farm' : 'rest';
}

/** The branches off a tunnel's stops (none off a great shaft or a way up to the surface). */
export function branchesOf(u: Underworld, ti: number): DeepBranch[] {
  let m = cache.get(u);
  if (!m) cache.set(u, (m = new Map()));
  const hit = m.get(ti);
  if (hit) return hit;
  const out: DeepBranch[] = [];
  m.set(ti, out);
  const t = u.tunnels[ti];
  if (!t || t.b < 0 || t.tier === 2) return out;
  const parts = partsOf(t), part = t.km / parts;
  const ends = [u.nodes[t.a], u.nodes[t.b]];
  const hamlets = [0, 0];
  for (let k = 1; k < parts; k++) {
    const r = mulberry32(hashString(`branch#${ti}#${t.a}#${t.b}#${k}`));
    r();
    // The nearer end, and whether a city stands there.
    const fromA = k * part, fromB = (parts - k) * part;
    const e = fromA <= fromB ? 0 : 1, km = Math.min(fromA, fromB), end = ends[e];
    let kind: BranchKind | null = null;
    if (end?.city && end.people !== undefined && km <= HAMLET_KM && hamlets[e] < HAMLETS_AT_END && r() < 0.5 * (1 - km / (HAMLET_KM * 1.4))) kind = 'hamlet';
    else if (r() < BRANCH_CHANCE) {
      const near = (k2: string) => ends.some((n) => n?.kind === k2);
      const weights: [BranchKind, number][] = [
        ['crystal', t.tier ? 1.6 : 1], ['mushroom', near('fungal') ? 2.4 : 1], ['shore', near('lake') || near('sea') ? 1.8 : 0.4],
        ['outpost', near('ruins') ? 1.6 : 0.6], ['den', 1], ['maze', 0.8], ['dead', 1.4],
      ];
      let x = r() * weights.reduce((s, [, w]) => s + w, 0);
      kind = 'dead';
      for (const [kk, w] of weights) if ((x -= w) < 0) {
        kind = kk;
        break;
      }
    }
    if (!kind) continue;
    const p = along(t, k / parts);
    // To the left of the way from `a`.
    const dir: [number, number] = [-p.dir[1], p.dir[0]];
    const len = kind === 'hamlet' ? 0.8 + 1.4 * r() : kind === 'dead' ? 0.2 + 0.5 * r() : 0.4 + 1.4 * r();
    const kLon = 1 / (111.2 * Math.max(0.1, DMath.cos((p.lat * Math.PI) / 180)));
    const lon = p.lon + dir[0] * len * kLon, lat = p.lat + (dir[1] * len) / 111.2;
    const id = `deepb${ti}s${k}`;
    // (Names drawn on a stream of their own, so neighbouring branches do not share them.)
    const rn = mulberry32(hashString(`branchname#${id}#${t.a}`));
    rn();
    if (kind === 'hamlet') {
      hamlets[e]++;
      const trade = tradeNear(end, t.tier, r);
      const folk = (CULTURES[end.people!]?.people ?? 'folk of the deep').replace(/^the /i, '');
      out.push({
        id, ti, k, kind, name: `${pick(rn, PRE)} ${pick(rn, SUF[trade])}`, note: trade === 'rest' ? `a waystation of the ${folk}` : `a hamlet of ${folk} ${TRADE_WORDS[trade]}`,
        km: len, lon, lat, dir, people: end.people, ...(end.realm !== undefined ? { realm: end.realm } : {}), trade, population: 20 + Math.floor(r() * 130),
      });
    } else {
      const d = PLACES[kind];
      out.push({ id, ti, k, kind, name: pick(rn, d.names), note: d.note, km: len, lon, lat, dir });
    }
  }
  return out;
}

/** Every branch of the deep. */
export function deepBranches(u: Underworld): DeepBranch[] {
  return u.tunnels.flatMap((_, ti) => branchesOf(u, ti));
}

/** A branch by its id ("deepb12s3"). */
export function branchById(u: Underworld, id: string): DeepBranch | undefined {
  const m = /^deep[bh](\d+)s(\d+)$/.exec(id);
  return m ? branchesOf(u, Number(m[1])).find((b) => b.k === Number(m[2])) : undefined;
}
