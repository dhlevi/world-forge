import { type Grid, distKm } from './grid';
import { Biome } from './biomes';
import { hashString, mulberry32, type Rng } from './rng';
import type { Settlement } from './settlements';
import type { LabelFeature } from './features';
import type { Vent } from './special';
import type { NameBank, Named } from '../names/names';
import type { FeatureKind } from '../names/cultures';
import { DMath } from '../dmath';

/**
 * The Underworld (fantasy worlds only): a network of caverns and tunnels below the continents, on
 * two tiers, made after everything else on random streams of its own (so nothing above changes).
 *
 * - The **upper deep**: great caverns, fungal forests, lakes, dwarven halls and chasms, most of
 *   them under mountains and hills, joined by natural tunnels and, between the dwarven halls, by
 *   built deep roads. Every delve opens on one of them.
 * - The **lower deep**: sunless seas, burning rifts, the ruins of a fallen people, vast fungal
 *   forests and abysses, further apart, joined by long tunnels, and reached from the upper deep by
 *   great shafts.
 * - **Ways in** from the surface: the delves' deep roads, lava tubes from volcanoes, and sinkholes
 *   (new named places on the surface).
 */

export type DeepKind = 'cavern' | 'fungal' | 'lake' | 'hall' | 'chasm' | 'sea' | 'rift' | 'ruins' | 'abyss';

export const DEEP_LABEL: Record<DeepKind, string> = {
  cavern: 'Great cavern', fungal: 'Fungal forest', lake: 'Underground lake', hall: 'Dwarven hall', chasm: 'Chasm',
  sea: 'Sunless sea', rift: 'Burning rift', ruins: 'Fallen city', abyss: 'Abyss',
};

// The deep's density (generator version 8, from play, 4 December 2026: denser than before, so that
// its roads are days long, not weeks): how many caverns on each tier (one to so much land, up to a
// most), how far apart at least, and the longest tunnel a neighbour is joined by.
const UPPER_PER_KM2 = 0.45e6, UPPER_MAX = 420, UPPER_APART_KM = 170, UPPER_LINK_KM = 420;
const LOWER_PER_KM2 = 2.2e6, LOWER_MAX = 110, LOWER_APART_KM = 380, LOWER_LINK_KM = 700;
// The chance of a sinkhole near a cavern of the upper deep that has no way in (fewer than before, the caverns being more).
const SINK_CHANCE = 0.22;

/** The furthest a great shaft's stair runs (km, centre to centre); further off, the shaft falls from a chasm of its own. */
export const SHAFT_KM = 40;
/** The longest tunnel made only to join a cut-off part of the deep to the rest (km); further, it gets a sinkhole from the land. */
export const JOIN_KM = 600;

const FEATURE: Record<DeepKind, FeatureKind> = {
  cavern: 'deepCavern', fungal: 'deepFungal', lake: 'deepLake', hall: 'deepHall', chasm: 'deepChasm',
  sea: 'deepSea', rift: 'deepRift', ruins: 'deepRuins', abyss: 'deepAbyss',
};

export interface DeepNode {
  id: number;
  /** 0 the upper deep, 1 the lower deep. */
  tier: 0 | 1;
  kind: DeepKind;
  lon: number;
  lat: number;
  /** Size (km across, roughly its radius). */
  r: number;
  name: string;
  en: string;
  seed: number;
  culture: number;
  /** Its outline: a ring of lon/lat points. */
  ring: number[][];
  /** Who lives here (gen/deep-peoples.ts): their culture, city and realm; or the horror that lurks here. */
  people?: number;
  city?: import('./deep-peoples').DeepCity;
  realm?: number;
  horror?: string;
  /**
   * A fallen city with no city of the living in it (docs/design/underworld.md, U5): who holds it now
   * (nobody; beasts; monsters; or dwellers of a people of the deep, survivors or scavengers).
   */
  ruin?: { held: 'empty' | 'beasts' | 'monsters' | 'dwellers'; people?: number; band?: 'survivors' | 'scavengers' };
  /**
   * A sunless sea (U5): the ways across it besides walking round. Boats for hire and a ferry where a
   * people of the deep lives on its shores (`people`), and a boat left drawn up at its landing.
   */
  sea?: { people?: number; ferry?: boolean; hire?: boolean; boat?: boolean };
  /** A hall under a living delve: the delve's settlement and name. */
  delve?: { sid: string; name: string };
}

export interface DeepTunnel {
  /** The nodes it joins (b is -1 for a way in from the surface, given by `entrance`). */
  a: number;
  b: number;
  /** 0 the upper deep, 1 the lower deep, 2 a great shaft between them. */
  tier: 0 | 1 | 2;
  /** A built deep road (dwarven), else a natural tunnel. */
  road: boolean;
  entrance?: number;
  name?: string;
  en?: string;
  km: number;
  pts: number[][];
}

export interface DeepEntrance {
  kind: 'delve' | 'vent' | 'sinkhole';
  lon: number;
  lat: number;
  node: number;
  name: string;
  en: string;
  /** The delve's settlement id. */
  sid?: string;
}

export interface Underworld {
  nodes: DeepNode[];
  tunnels: DeepTunnel[];
  entrances: DeepEntrance[];
  /** The peoples of the deep (culture indices) and their realms (gen/deep-peoples.ts). */
  peoples?: number[];
  realms?: import('./deep-peoples').DeepRealm[];
}

export interface UnderInputs {
  height: Float32Array;
  lakeDepth: Float32Array;
  temp: Float32Array;
  precip: Float32Array;
  biome: Uint8Array;
  culture: Uint8Array;
  special: Uint8Array;
}

export function underworld(
  g: Grid, f: UnderInputs, settlements: Settlement[], vents: Vent[], bank: NameBank, seed: string,
): { world: Underworld; labels: LabelFeature[] } {
  const { W, H, N } = g;
  const rng = (k: string): Rng => mulberry32(hashString(`${seed}#under#${k}`));
  const lon = (c: number) => g.lonDeg[c % W], lat = (c: number) => g.latDeg[(c / W) | 0];
  const land = (c: number) => f.height[c] > 0 && f.lakeDepth[c] <= 0;
  const cellAt = (lo: number, la: number) => {
    const i = ((Math.floor(((lo + 180) / 360) * W) % W) + W) % W;
    return Math.min(H - 1, Math.max(0, Math.floor(((90 - la) / 180) * H))) * W + i;
  };
  let landArea = 0;
  for (let c = 0; c < N; c++) if (f.height[c] > 0) landArea += g.areaKm2[(c / W) | 0];
  const nodes: DeepNode[] = [];
  const tunnels: DeepTunnel[] = [];
  const entrances: DeepEntrance[] = [];
  const labels: LabelFeature[] = [];
  // (A great-circle distance is never less than the difference of latitude: LAT_KM a degree, a
  // little under the truth. It spares most of the reckoning of distances below, and changes none
  // of what is chosen.)
  const LAT_KM = 111;
  const far = (lo: number, la: number, tier: 0 | 1, km: number) => nodes.every((n) => n.tier !== tier || Math.abs(n.lat - la) * LAT_KM >= km || distKm(n.lon, n.lat, lo, la) >= km);
  const count = [0, 0];
  const addNode = (tier: 0 | 1, kind: DeepKind, lo: number, la: number, r: number, rr: Rng, named?: Named): DeepNode => {
    const c = cellAt(lo, la);
    const id = nodes.length;
    // A hall with no delve above it is a lost hold of a people long gone.
    const n: Named = named ?? (kind === 'hall'
      ? bank.named(f.culture[c] ?? 0, rr() < 0.5 ? 'the Lost Hold of {0}' : 'the Sealed Halls of {0}', [bank.featureNamed('deepHall', f.culture[c] ?? 0, `deep${id}`)].map((q) => ({ name: q.name.replace(/^the /i, ''), en: q.en.replace(/^the /i, '') })))
      : bank.featureNamed(FEATURE[kind], f.culture[c] ?? 0, `deep${id}`));
    const node: DeepNode = { id, tier, kind, lon: lo, lat: la, r, name: n.name, en: n.en, seed: Math.floor(rr() * DMath.pow(2, 31)), culture: f.culture[c] ?? 0, ring: [] };
    // An irregular outline: a few harmonics round a circle (a long, narrow shape for chasms and rifts).
    const ph = [rr() * 6.3, rr() * 6.3, rr() * 6.3], amp = [0.18 + 0.1 * rr(), 0.1 + 0.08 * rr(), 0.06];
    const long = kind === 'chasm' || kind === 'rift' ? 2.6 : kind === 'sea' ? 1.5 : 1.15 + 0.3 * rr();
    const rot = rr() * Math.PI;
    const kLat = 1 / 111.2, kLon = kLat / Math.max(0.1, DMath.cos((la * Math.PI) / 180));
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const s = 1 + amp[0] * DMath.sin(2 * a + ph[0]) + amp[1] * DMath.sin(3 * a + ph[1]) + amp[2] * DMath.sin(5 * a + ph[2]);
      const x0 = DMath.cos(a) * r * s * Math.sqrt(long), y0 = (DMath.sin(a) * r * s) / Math.sqrt(long);
      const x = x0 * DMath.cos(rot) - y0 * DMath.sin(rot), y = x0 * DMath.sin(rot) + y0 * DMath.cos(rot);
      node.ring.push([lo + x * kLon, la + y * kLat]);
    }
    node.ring.push(node.ring[0]);
    nodes.push(node);
    count[tier]++;
    return node;
  };

  // ---- The upper deep ----------------------------------------------------------------------------
  const ru = rng('upper');
  // A dwarven hall beneath every delve.
  for (const s of settlements) {
    if (!s.delve || !far(s.lon, s.lat, 0, 300)) continue;
    const a = ru() * Math.PI * 2, d = 25 + 30 * ru();
    const c = cellAt(s.lon, s.lat), base = { name: s.name ?? '', en: s.nameEn ?? s.name ?? '' };
    const named = bank.named(s.culture ?? f.culture[c] ?? 0, ru() < 0.5 ? 'the Halls of {0}' : ru() < 0.5 ? '{0} Deephall' : 'the Deep Gate of {0}', [base]);
    addNode(0, 'hall', s.lon + (DMath.cos(a) * d) / (111.2 * Math.max(0.1, DMath.cos((s.lat * Math.PI) / 180))), s.lat + (DMath.sin(a) * d) / 111.2, 22 + 18 * ru(), ru, named);
  }
  const nUpper = Math.max(40, Math.min(UPPER_MAX, Math.round(landArea / UPPER_PER_KM2)));
  const cand: { c: number; s: number }[] = [];
  for (let c = 0; c < N; c++) {
    if (!land(c)) continue;
    const mount = Math.min(1, Math.max(0, (f.height[c] - 200) / 2300));
    cand.push({ c, s: ru() + 0.9 * mount + (f.special[c] === 7 || f.special[c] === 1 ? 0.3 : 0) });
  }
  cand.sort((a, b) => b.s - a.s);
  for (const { c } of cand) {
    if (count[0] >= nUpper) break;
    if (!far(lon(c), lat(c), 0, UPPER_APART_KM)) continue;
    const x = ru();
    const wet = f.precip[c] > 900 && f.temp[c] > 4;
    const kind: DeepKind = f.special[c] === 4 || (wet && x < 0.25) ? 'fungal'
      : f.height[c] > 1500 && x < 0.2 ? 'hall' : x < 0.42 ? 'lake' : x < 0.55 ? 'chasm' : x < 0.66 ? 'fungal' : 'cavern';
    addNode(0, kind, lon(c), lat(c), kind === 'hall' ? 22 + 18 * ru() : 30 + 45 * ru(), ru);
  }

  // ---- The lower deep ----------------------------------------------------------------------------
  const rl = rng('lower');
  const nLower = Math.max(10, Math.min(LOWER_MAX, Math.round(landArea / LOWER_PER_KM2)));
  const cand2 = cand.map((q) => ({ c: q.c, s: rl() + (f.special[q.c] === 7 || f.special[q.c] === 2 ? 0.4 : 0) })).sort((a, b) => b.s - a.s);
  for (const { c } of cand2) {
    if (count[1] >= nLower) break;
    if (!far(lon(c), lat(c), 1, LOWER_APART_KM)) continue;
    const x = rl();
    const hot = f.special[c] === 7 || f.special[c] === 2 || f.special[c] === 1;
    const kind: DeepKind = hot && x < 0.5 ? 'rift' : x < 0.3 ? 'sea' : x < 0.45 ? 'rift' : x < 0.65 ? 'ruins' : x < 0.82 ? 'fungal' : 'abyss';
    addNode(1, kind, lon(c), lat(c), kind === 'sea' ? 110 + 140 * rl() : 55 + 60 * rl(), rl);
  }

  // ---- Tunnels: a relative-neighbourhood graph on each tier, then shafts between the tiers -------
  const rt = rng('tunnels');
  const meander = (a: number[], b: number[], amt: number) => {
    let pts = [a, b];
    for (let l = 0; l < 4; l++) {
      const out = [pts[0]];
      for (let k = 1; k < pts.length; k++) {
        const p = pts[k - 1], q = pts[k], dx = q[0] - p[0], dy = q[1] - p[1];
        const o = (rt() - 0.5) * 2 * amt;
        out.push([(p[0] + q[0]) / 2 - dy * o, (p[1] + q[1]) / 2 + dx * o], q);
      }
      pts = out;
      amt *= 0.6;
    }
    return pts;
  };
  const unwrap = (a: number[], b: number[]) => [b[0] + (b[0] - a[0] > 180 ? -360 : b[0] - a[0] < -180 ? 360 : 0), b[1]];
  const join = (a: DeepNode, b: DeepNode, tier: 0 | 1 | 2, road: boolean) => {
    const pa = [a.lon, a.lat], pb = unwrap(pa, [b.lon, b.lat]);
    tunnels.push({ a: a.id, b: b.id, tier, road, km: distKm(a.lon, a.lat, b.lon, b.lat), pts: meander(pa, pb, road ? 0.08 : 0.18) });
  };
  for (const tier of [0, 1] as const) {
    const list = nodes.filter((n) => n.tier === tier);
    const max = tier === 0 ? UPPER_LINK_KM : LOWER_LINK_KM;
    // (Each distance reckoned once, by the nodes' places in the list.)
    const n = list.length, dm = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) dm[i * n + j] = dm[j * n + i] = distKm(list[i].lon, list[i].lat, list[j].lon, list[j].lat);
    const parent = Int32Array.from({ length: n }, (_, i) => i);
    const root = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dij = dm[i * n + j];
        if (dij > max) continue;
        // Relative neighbours: no third node closer to both.
        let between = false;
        for (let k = 0; k < n && !between; k++) between = k !== i && k !== j && dm[i * n + k] < dij && dm[j * n + k] < dij;
        if (between) continue;
        join(list[i], list[j], tier, tier === 0 && list[i].kind === 'hall' && list[j].kind === 'hall');
        parent[root(i)] = root(j);
      }
    }
    // Join what is left apart, by the shortest links, if not too long.
    // (The lower deep's parts need no joining: each has its great shaft.)
    const reach = max * (tier === 0 ? 1.8 : 1);
    for (let pass = 0; pass < n; pass++) {
      let best: [number, number, number] | null = null;
      for (let i = 0; i < n; i++) {
        const ri = root(i);
        for (let j = 0; j < n; j++) {
          const dd = dm[i * n + j];
          if (dd >= reach || (best && dd >= best[2]) || ri === root(j)) continue;
          best = [i, j, dd];
        }
      }
      if (!best) break;
      join(list[best[0]], list[best[1]], tier, false);
      parent[root(best[0])] = root(best[1]);
    }
  }
  // A great shaft is a stair down a hole, not a road: where the nearest cavern above is further off
  // than SHAFT_KM, the shaft falls from a chasm of the upper deep beside the cavern below (its head),
  // and the head is joined to the cavern above by a tunnel of the upper deep (with its waypoints) if
  // one could be, else to the nearest cavern reached from the land (below) (from play, 4 December 2026).
  const shaft = (up: DeepNode, lo: DeepNode, dd: number) => {
    if (dd <= SHAFT_KM) {
      join(up, lo, 2, false);
      return;
    }
    const pu = unwrap([lo.lon, lo.lat], [up.lon, up.lat]), hd = SHAFT_KM * 0.6, f = hd / dd;
    const hlo0 = lo.lon + (pu[0] - lo.lon) * f, hla = lo.lat + (pu[1] - lo.lat) * f, hlo = hlo0 > 180 ? hlo0 - 360 : hlo0 < -180 ? hlo0 + 360 : hlo0;
    // (Where a cavern of the upper deep reaches out over the head's place, the shaft falls from it.)
    const over = nodes.find((n) => n.tier === 0 && Math.abs(n.lat - hla) * LAT_KM < n.r + 20 && distKm(n.lon, n.lat, hlo, hla) < n.r + 20);
    if (over) {
      join(over, lo, 2, false);
      return;
    }
    const head = addNode(0, 'chasm', hlo, hla, 8 + 6 * rt(), rt);
    join(head, lo, 2, false);
    if (dd - hd <= JOIN_KM) join(up, head, 0, false);
  };
  // Each part of the lower deep is reached by a great shaft from the nearest cavern above.
  for (const lo of nodes.filter((n) => n.tier === 1)) {
    let best: DeepNode | null = null, bd = Infinity;
    for (const up of nodes) {
      if (up.tier !== 0 || Math.abs(up.lat - lo.lat) * LAT_KM >= bd) continue;
      const dd = distKm(lo.lon, lo.lat, up.lon, up.lat);
      if (dd < bd) {
        bd = dd;
        best = up;
      }
    }
    if (best && bd < 900) shaft(best, lo, bd);
  }
  // Every part of the lower deep is reached from above (docs/design/underworld.md, U5): a part with
  // no shaft gets one, from its cavern nearest the upper deep, however long.
  {
    const lower = nodes.filter((n) => n.tier === 1), up = nodes.filter((n) => n.tier === 0);
    const part = new Map<number, number>();
    for (const n of lower) {
      if (part.has(n.id)) continue;
      const st = [n.id];
      part.set(n.id, n.id);
      while (st.length) {
        const x = st.pop()!;
        for (const t of tunnels) {
          if (t.tier !== 1) continue;
          const o = t.a === x ? t.b : t.b === x ? t.a : -1;
          if (o >= 0 && !part.has(o)) {
            part.set(o, n.id);
            st.push(o);
          }
        }
      }
    }
    const shafted = new Set(tunnels.filter((t) => t.tier === 2).map((t) => part.get(nodes[t.a].tier === 1 ? t.a : t.b)));
    for (const root of new Set(part.values())) {
      if (shafted.has(root) || !up.length) continue;
      let best: [DeepNode, DeepNode, number] | null = null;
      for (const lo of lower) {
        if (part.get(lo.id) !== root) continue;
        for (const u of up) {
          if (best && Math.abs(u.lat - lo.lat) * LAT_KM >= best[2]) continue;
          const dd = distKm(lo.lon, lo.lat, u.lon, u.lat);
          if (!best || dd < best[2]) best = [u, lo, dd];
        }
      }
      if (best) shaft(best[0], best[1], best[2]);
    }
  }

  // ---- Ways in from the surface -------------------------------------------------------------------
  const re = rng('entrances');
  const nearest = (lo: number, la: number, km: number) => {
    let best: DeepNode | null = null, bd = km;
    for (const n of nodes) {
      if (n.tier !== 0 || Math.abs(n.lat - la) * LAT_KM >= bd) continue;
      const dd = distKm(lo, la, n.lon, n.lat);
      if (dd < bd) {
        bd = dd;
        best = n;
      }
    }
    return best;
  };
  const inWay = (kind: DeepEntrance['kind'], lo: number, la: number, node: DeepNode, named: Named, road: boolean, sid?: string) => {
    const e = entrances.length;
    entrances.push({ kind, lon: lo, lat: la, node: node.id, name: named.name, en: named.en, ...(sid ? { sid } : {}) });
    const pa = [lo, la], pb = unwrap(pa, [node.lon, node.lat]);
    tunnels.push({ a: node.id, b: -1, tier: 0, road, entrance: e, km: distKm(lo, la, node.lon, node.lat), pts: meander(pa, pb, road ? 0.06 : 0.15) });
  };
  for (const s of settlements) {
    if (!s.delve) continue;
    const n = nearest(s.lon, s.lat, 450);
    if (!n) continue;
    s.deepTo = { name: n.name, en: n.en };
    inWay('delve', s.lon, s.lat, n, { name: s.name ?? '', en: s.nameEn ?? s.name ?? '' }, true, s.id);
  }
  for (const v of vents) {
    if (v.activity === 0 || re() > 0.6) continue;
    const n = nearest(v.lon, v.lat, 350);
    if (n) inWay('vent', v.lon, v.lat, n, { name: v.name, en: v.en ?? v.name }, false);
  }
  // Sinkholes: a way down near caverns that have none, on land away from the towns.
  const towns = settlements.filter((s) => s.tier !== 'village');
  let nSink = 0;
  for (const n of nodes) {
    if (n.tier !== 0 || entrances.some((e) => e.node === n.id) || re() > SINK_CHANCE) continue;
    for (let t = 0; t < 12; t++) {
      const a = re() * Math.PI * 2, d = 30 + 110 * re();
      const lo = n.lon + (DMath.cos(a) * d) / (111.2 * Math.max(0.1, DMath.cos((n.lat * Math.PI) / 180))), la = n.lat + (DMath.sin(a) * d) / 111.2;
      const c = cellAt(lo, la);
      if (!land(c) || (f.biome[c] as Biome) === Biome.IceSheet || f.special[c] === 3) continue;
      if (towns.some((s) => Math.abs(s.lat - la) * LAT_KM < 20 && distKm(s.lon, s.lat, lo, la) < 20)) continue;
      const nm = bank.featureNamed('sinkhole', f.culture[c] ?? 0, `sink${nSink++}`);
      inWay('sinkhole', lo, la, n, nm, false);
      labels.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lo, la] }, properties: { kind: 'sinkhole', name: nm.name, ...(nm.en !== nm.name ? { en: nm.en } : {}), rank: 2, minz: 6.2, maxz: 13 } } as LabelFeature);
      break;
    }
  }
  // Every cavern reached from the land (from play, 4 December 2026), by a way in of its own or by
  // the tunnels. A part of the deep that none reaches is joined from its cavern nearest to one that
  // is: by a tunnel of the upper deep, or down a great shaft to a cavern of the lower deep where
  // that is nearer (falling from a chasm of its own, as above, if far), if no longer than JOIN_KM;
  // else it is given a sinkhole from the land near it; and only if no land lies near, joined
  // however far.
  {
    const reached = new Set(entrances.map((e) => e.node));
    const spread = () => {
      const st = [...reached];
      while (st.length) {
        const x = st.pop()!;
        for (const t of tunnels) {
          if (t.b < 0) continue;
          const o = t.a === x ? t.b : t.b === x ? t.a : -1;
          if (o >= 0 && !reached.has(o)) {
            reached.add(o);
            st.push(o);
          }
        }
      }
    };
    const sinkNear = (h: DeepNode): boolean => {
      for (let t = 0; t < 40; t++) {
        const a = re() * Math.PI * 2, d = 15 + (t < 20 ? 60 : 300) * re();
        const lo = h.lon + (DMath.cos(a) * d) / (111.2 * Math.max(0.1, DMath.cos((h.lat * Math.PI) / 180))), la = h.lat + (DMath.sin(a) * d) / 111.2;
        const c = cellAt(lo, la);
        // (Under the ice, at the last, a shaft melted down through it will do.)
        if (!land(c) || (t < 20 && (f.biome[c] as Biome) === Biome.IceSheet) || f.special[c] === 3) continue;
        if (towns.some((s) => Math.abs(s.lat - la) * LAT_KM < 20 && distKm(s.lon, s.lat, lo, la) < (t < 20 ? 20 : 8))) continue;
        const nm = bank.featureNamed('sinkhole', f.culture[c] ?? 0, `sink${nSink++}`);
        inWay('sinkhole', lo, la, h, nm, false);
        labels.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lo, la] }, properties: { kind: 'sinkhole', name: nm.name, ...(nm.en !== nm.name ? { en: nm.en } : {}), rank: 2, minz: 6.2, maxz: 13 } } as LabelFeature);
        return true;
      }
      return false;
    };
    // Joined: `u` (not reached, of the upper deep) to `r` (reached, of either tier).
    const link = (r: DeepNode, u: DeepNode, dd: number) => {
      if (r.tier === 0) join(r, u, 0, false);
      else if (dd <= SHAFT_KM) join(u, r, 2, false);
      else {
        const pu = unwrap([r.lon, r.lat], [u.lon, u.lat]), f2 = (SHAFT_KM * 0.6) / dd;
        const hlo0 = r.lon + (pu[0] - r.lon) * f2, hla = r.lat + (pu[1] - r.lat) * f2;
        const head = addNode(0, 'chasm', hlo0 > 180 ? hlo0 - 360 : hlo0 < -180 ? hlo0 + 360 : hlo0, hla, 8 + 6 * rt(), rt);
        join(head, r, 2, false);
        join(head, u, 0, false);
      }
    };
    spread();
    for (let pass = 0; pass < nodes.length * 2 && reached.size; pass++) {
      const upper = nodes.filter((n) => n.tier === 0);
      if (!upper.some((n) => !reached.has(n.id))) break;
      let best: [DeepNode, DeepNode, number] | null = null;
      for (const p of nodes) {
        if (!reached.has(p.id)) continue;
        for (const q of upper) {
          if (reached.has(q.id) || (best && Math.abs(q.lat - p.lat) * LAT_KM >= best[2])) continue;
          const dd = distKm(p.lon, p.lat, q.lon, q.lat);
          if (!best || dd < best[2]) best = [p, q, dd];
        }
      }
      if (!best) break;
      if (best[2] <= JOIN_KM || !sinkNear(best[1])) link(best[0], best[1], best[2]);
      reached.add(best[1].id);
      spread();
    }
  }
  // The deep roads take the name of a hall they serve.
  let nRoad = 0;
  for (const t of tunnels) {
    if (!t.road || t.tier !== 0) continue;
    const hall = nodes[t.a].kind === 'hall' ? nodes[t.a] : t.b >= 0 && nodes[t.b].kind === 'hall' ? nodes[t.b] : nodes[t.a];
    const nm = bank.featureNamed('deepRoad', hall.culture, `road${nRoad++}`);
    t.name = nm.name;
    if (nm.en !== nm.name) t.en = nm.en;
  }
  return { world: { nodes, tunnels, entrances }, labels };
}
