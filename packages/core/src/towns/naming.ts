import { CULTURES } from '../names/cultures';
import { type NameBank, deityName, innName } from '../names/names';
import type { Rng } from '../gen/rng';
import { type Poly, type Pt, area, centroid, distToLine, distToSeg, pointInPoly } from './geom';
import type { PlanFeature, PlanOut } from './plan';
import type { CityTheme } from '../lore/themes';
import { DMath } from '../dmath';
import { pick } from '../gen/rng';

/**
 * Names and lettering for town plans: quarters (groups of wards), districts (market, castle,
 * docks, temple, garrison, cemetery, gardens), streets, and notable buildings (inns, taverns,
 * smithies, bakeries, the town hall, a library...). Building roles are written onto the
 * building features, where the interiors pick them up.
 */

export type WardKind = 'plaza' | 'temple' | 'citadel' | 'park' | 'harbour' | 'ward' | 'rich' | 'garrison' | 'graveyard'
  // Wards of the city themes: a merchants' counting-house quarter, a rookery, a ruined quarter, a
  // forge quarter, a mages' tower in its garden, and a pilgrims' square by a great temple.
  | 'counting' | 'slum' | 'ruins' | 'forge' | 'tower' | 'pilgrims' | 'prison' | 'labyrinth' | 'arena' | '';

export interface WardInfo {
  poly: Poly;
  c: Pt;
  kind: WardKind;
  inside: boolean;
  /** Patch indices of neighbouring wards. */
  nbrs: number[];
  /** Near the sea, a lake or a river. */
  waterside: boolean;
  high: boolean;
}

export interface BuildingRef {
  f: PlanFeature;
  c: Pt;
  ward: number;
}

export interface CityNaming {
  names: NameBank;
  culture: number;
  key: string;
  town: boolean;
  population: number;
  wards: WardInfo[];
  inner: number[];
  /** Suburb wards outside the walls. */
  outer: number[];
  gates: Pt[];
  streets: { f: PlanFeature; pts: Pt[]; gate: number }[];
  roads: { f: PlanFeature; pts: Pt[]; gate: number }[];
  buildings: BuildingRef[];
  out: PlanOut;
  rnd: Rng;
  /** The town's name in English (for "the University of ..."). */
  place?: string;
  /** A university city (in the richest Old World realms). */
  university?: boolean;
  /** No guilds (tribal towns). */
  noGuilds?: boolean;
  /** The city's theme (see lore/themes.ts). */
  theme?: CityTheme;
  /** A holy town or city. */
  holy?: boolean;
  /** A city of the deep: the people who built it (shadowelf, deepgnome...; towns/deep-towns.ts). */
  deep?: string;
}

/**
 * Guilds a city may house, with how common each is and where its hall stands: by the market, by a
 * gate, in a rich ward, by the harbour or by the garrison. The thieves keep no hall: their guild
 * hides in the sewers (dungeons/kinds.ts).
 */
const GUILDS: { id: string; label: string[]; w: number; at: 'plaza' | 'gate' | 'rich' | 'harbour' | 'garrison'; minPop: number }[] = [
  { id: 'adventurers', label: ['Adventurers\' Guild', 'Adventurers\' Hall', 'the Free Companies\' Hall'], w: 3, at: 'gate', minPop: 4000 },
  { id: 'warriors', label: ['Warriors\' Guild', 'Fighters\' Guild', 'Hall of Arms'], w: 2, at: 'garrison', minPop: 6000 },
  { id: 'cartographers', label: ['Cartographers\' Guild', 'Guild of Map-makers', 'Chart House'], w: 1.5, at: 'harbour', minPop: 8000 },
  { id: 'alchemists', label: ['Alchemists\' Guild', 'Guild of Alchemists', 'Hall of the Philosophers\' Stone'], w: 1.5, at: 'plaza', minPop: 8000 },
  { id: 'mages', label: ['Mages\' Guild', 'Arcane Collegium', 'Tower of the Magi'], w: 1.2, at: 'rich', minPop: 15000 },
  { id: 'masons', label: ['Masons\' Guild', 'Masons\' Lodge'], w: 1.5, at: 'plaza', minPop: 6000 },
  { id: 'smiths', label: ['Smiths\' Guild', 'Guild of Smiths'], w: 1.2, at: 'gate', minPop: 6000 },
  { id: 'weavers', label: ['Weavers\' Guild', 'Cloth Hall'], w: 1.2, at: 'plaza', minPop: 6000 },
  { id: 'physicians', label: ['Guild of Physicians', 'Barber-Surgeons\' Hall'], w: 1, at: 'plaza', minPop: 10000 },
];

const DIRS = ['East', 'North-east', 'North', 'North-west', 'West', 'South-west', 'South', 'South-east'];
export function compass(p: Pt): string {
  const a = DMath.atan2(p[1], p[0]);
  return DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
const short = (dir: string) => dir.replace('North-', 'North').replace('South-', 'South').replace('east', 'east').replace('west', 'west');

const CRAFTS = ['Thieves', 'Hang-Mans', 'Tanners', 'Weavers', 'Smiths', 'Coopers', 'Potters', 'Chandlers', 'Masons', 'Dyers', 'Carpenters', 'Fullers', 'Cordwainers', 'Bakers', 'Brewers', 'Glovers', 'Foreigners', 'Forgers', 'Alchemists', 'Mages', 'Traders', 'Merchants', 'Bonemans'];
const QUARTER_WORDS = ['District', 'Quarter', 'Ward', 'Row', 'End', 'Alleys'];

export function labelCity(n: CityNaming): void {
  const { names, culture, key, wards, inner, out, rnd } = n;
  const cul = CULTURES[culture] ?? CULTURES[0];
  const proper = (k: string) => names.proper(cul, names.rng(`${key}:${k}`));
  const used = new Set<string>();
  const unique = (make: () => string) => {
    for (let t = 0; t < 6; t++) {
      const s = make();
      if (!used.has(s)) {
        used.add(s);
        return s;
      }
    }
    return make();
  };
  const gateName = (g: number) => {
    const d = compass(n.gates[g]);
    return `${short(d)}gate`;
  };

  // ---- Districts ---------------------------------------------------------------------------
  const harbourNear = (i: number) => wards[i].nbrs.some((j) => wards[j].kind === 'harbour');
  wards.forEach((w, i) => {
    if (!w.inside && w.kind !== 'graveyard') return;
    let label = '';
    switch (w.kind) {
      case 'plaza':
        label = unique(() => (harbourNear(i) && rnd() < 0.5 ? 'Fish Market' : pick(rnd, ['Market Square', 'the Market', `${proper('mkt')} Market`, 'Corn Market', 'High Market'])));
        break;
      case 'temple':
        label = unique(() => deityName(names, culture, `${key}:temple${i}`));
        break;
      case 'citadel':
        label = unique(() => pick(rnd, ['the Citadel', `${proper('castle')} Castle`, `Castle ${proper('castle2')}`, 'the Keep']));
        break;
      case 'park':
        label = unique(() => pick(rnd, [`${proper(`park${i}`)} Gardens`, 'the Green', `${proper(`park${i}`)} Park`, 'the Commons']));
        break;
      case 'harbour':
        label = unique(() => pick(rnd, ['the Docks', `${proper(`wharf${i}`)} Wharf`, 'the Harbour', 'the Quays']));
        break;
      case 'garrison':
        label = unique(() => pick(rnd, ['the Garrison', 'the Barracks', `${proper('fort')} Barracks`]));
        break;
      case 'graveyard':
        label = unique(() => pick(rnd, [`${proper(`grave${i}`)} Cemetery`, 'the Graveyard', `${proper(`grave${i}`)} Burial Ground`, 'the Old Cemetery']));
        break;
      case 'pilgrims':
        label = unique(() => pick(rnd, ['Pilgrims\' Square', 'the Pardon Market', 'Relic Market', 'the Pilgrims\' Court']));
        break;
      case 'tower':
        label = unique(() => pick(rnd, ['the Arcanum', 'Tower Gardens', 'the Magisterium']));
        break;
      case 'ruins':
        label = unique(() => pick(rnd, ['the Burnt Quarter', 'the Ruins', 'the Old Quarter', 'the Fallen Ward']));
        break;
    }
    if (label) out.point('dlabel', labelSpot(w), { name: label });
  });

  // ---- Quarters ----------------------------------------------------------------------------
  // Grow quarters from well-spread seeds over the ward adjacency graph.
  const q = Math.max(1, Math.min(7, Math.round(inner.length / (n.town ? 5 : 7))));
  if (inner.length >= 5) {
    const seeds: number[] = [];
    const dist = (a: number, b: number) => DMath.hypot2(wards[a].c[0] - wards[b].c[0], wards[a].c[1] - wards[b].c[1]);
    seeds.push(inner.reduce((a, b) => (DMath.hypot(...wards[b].c) < DMath.hypot(...wards[a].c) ? b : a)));
    while (seeds.length < q) {
      let best = -1, bd = -1;
      for (const i of inner) {
        const d = Math.min(...seeds.map((s) => dist(s, i)));
        if (d > bd) {
          bd = d;
          best = i;
        }
      }
      if (best < 0) break;
      seeds.push(best);
    }
    const owner = new Map<number, number>();
    const queue: number[] = [];
    seeds.forEach((s, k) => {
      owner.set(s, k);
      queue.push(s);
    });
    const innerSet = new Set(inner);
    for (let h = 0; h < queue.length; h++) {
      const i = queue[h];
      for (const j of wards[i].nbrs) {
        if (!innerSet.has(j) || owner.has(j)) continue;
        owner.set(j, owner.get(i)!);
        queue.push(j);
      }
    }
    const groups: number[][] = seeds.map(() => []);
    for (const [i, k] of owner) groups[k].push(i);
    groups.forEach((g, k) => {
      if (!g.length) return;
      const has = (kind: WardKind) => g.some((i) => wards[i].kind === kind);
      const share = (kind: WardKind) => g.filter((i) => wards[i].kind === kind).length / g.length;
      const gateIdx = n.gates.findIndex((gp) => g.some((i) => DMath.hypot2(wards[i].c[0] - gp[0], wards[i].c[1] - gp[1]) < 0.9 * Math.sqrt(area(wards[i].poly))));
      const name = unique(() => {
        if (k === 0 && rnd() < 0.6) return 'Old Town';
        if (has('citadel')) return pick(rnd, ['Castle Quarter', 'Castle Ward', 'the Castlegate']);
        if (has('harbour')) return pick(rnd, ['Harbour Quarter', 'Waterside', 'the Docklands']);
        if (has('temple')) return pick(rnd, ['Temple Quarter', 'Cathedral Close', 'the Holy Quarter']);
        if (has('plaza')) return pick(rnd, ['Market Quarter', 'Old Town', 'the Chepe']);
        if (has('garrison')) return pick(rnd, ['the Garrison Ward', 'Soldiers\' Quarter']);
        if (has('counting')) return pick(rnd, ['Counting-house Quarter', 'the Exchange Quarter', 'Lombard Quarter', 'Bankers\' Row']);
        if (has('slum')) return pick(rnd, ['the Rookery', 'Lower Town', 'the Warrens', 'the Shambles', 'the Sinks']);
        if (has('forge')) return pick(rnd, ['the Forges', 'Smiths\' Quarter', 'Foundry Row', 'the Anvils']);
        if (share('rich') >= 0.3) return g.some((i) => wards[i].high) ? 'the Heights' : pick(rnd, ['Noble Quarter', 'Gold Ward', 'the Lords\' Quarter']);
        if (gateIdx >= 0 && rnd() < 0.6) return gateName(gateIdx);
        if (g.some((i) => wards[i].waterside) && rnd() < 0.5) return pick(rnd, ['Tanners\' Quarter', 'Dyers\' Row', 'Riverside', 'Fullers\' Ward']);
        return rnd() < 0.55 ? `${pick(rnd, CRAFTS)}' ${pick(rnd, QUARTER_WORDS)}` : `${proper(`q${k}`)} ${pick(rnd, QUARTER_WORDS)}`;
      });
      // Letter it on the most central ward of the quarter.
      let cx = 0, cy = 0;
      for (const i of g) {
        cx += wards[i].c[0] / g.length;
        cy += wards[i].c[1] / g.length;
      }
      const at = g.reduce((a, b) => (DMath.hypot2(wards[b].c[0] - cx, wards[b].c[1] - cy) < DMath.hypot2(wards[a].c[0] - cx, wards[a].c[1] - cy) ? b : a));
      // Keep clear of the district label on the same ward.
      const w = wards[at];
      const spot: Pt = w.kind === 'ward' || w.kind === 'rich' ? labelSpot(w) : [w.c[0] * 0.85 + cx * 0.15, w.c[1] * 0.85 + cy * 0.15 + 25];
      out.point('qlabel', spot, { name });
    });
  }
  // Suburbs: one name per gate road.
  const subByGate = new Map<number, number[]>();
  for (const i of n.outer) {
    let g = -1, bd = Infinity;
    n.gates.forEach((gp, k) => {
      const d = DMath.hypot2(wards[i].c[0] - gp[0], wards[i].c[1] - gp[1]);
      if (d < bd) {
        bd = d;
        g = k;
      }
    });
    if (g >= 0) subByGate.set(g, [...(subByGate.get(g) ?? []), i]);
  }
  for (const [g, list] of subByGate) {
    if (list.length < 2) continue;
    const waterside = list.filter((i) => wards[i].waterside).length > list.length / 2;
    const name = unique(() => waterside ? pick(rnd, ['Fishertown', 'Riverside', 'the Strand', 'Waterside']) : pick(rnd, [`${short(compass(n.gates[g]))} End`, `${proper(`sub${g}`)} End`, `${proper(`sub${g}`)}`, `Without ${gateName(g)}`]));
    const mid = list.reduce((a, b) => (DMath.hypot(...wards[b].c) < DMath.hypot(...wards[a].c) ? b : a));
    out.point('qlabel', labelSpot(wards[mid]), { name });
  }

  // ---- Streets -----------------------------------------------------------------------------
  const plazaName = 'Market';
  n.streets.forEach((st, k) => {
    // gate -1: the street between a twin town's two markets.
    if (st.gate < 0) {
      st.f.properties.name = unique(() => (rnd() < 0.5 ? 'Bridge Street' : `${proper(`street${k}`)} Way`));
      return;
    }
    const g = gateName(st.gate);
    st.f.properties.name = unique(() => (k === 0 && rnd() < 0.5 ? 'High Street' : rnd() < 0.6 ? `${g} Street` : `${proper(`street${k}`)} Street`));
    void plazaName;
  });
  n.roads.forEach((rd, k) => {
    rd.f.properties.name = unique(() => `${short(compass(n.gates[rd.gate]))} Road`);
    void k;
  });

  // ---- Notable buildings -------------------------------------------------------------------
  const P = n.population;
  const taken = new Set<BuildingRef>();
  // Halls want a building of some size: the larger half of the town's.
  // (In square metres: from play, 8 December 2026, it had been reckoned in degrees.)
  const sizeMemo = new Map<PlanFeature, number>();
  const sizeOf = (b: BuildingRef) => {
    let a = sizeMemo.get(b.f);
    if (a === undefined) sizeMemo.set(b.f, (a = b.f.geometry.type === 'Polygon' ? Math.abs(area(n.out.ringOf(b.f))) : 0));
    return a;
  };
  const sizes = n.buildings.map(sizeOf).sort((a, b) => a - b);
  const bigMin = sizes[Math.floor(sizes.length * 0.55)] ?? 0;
  const big = (b: BuildingRef) => sizeOf(b) >= bigMin;
  const nearestTo = (pts: Pt[], filter: (b: BuildingRef) => boolean, count: number, maxD = Infinity) => {
    const cands = n.buildings.filter((b) => !taken.has(b) && filter(b))
      .map((b) => ({ b, d: Math.min(...pts.map((p) => DMath.hypot2(b.c[0] - p[0], b.c[1] - p[1]))) + rnd() * 25 }))
      .filter((x) => x.d < maxD)
      .sort((a, b) => a.d - b.d);
    const outB: BuildingRef[] = [];
    for (const x of cands) {
      if (outB.length >= count) break;
      // Spread them out a little.
      if (outB.some((o) => DMath.hypot2(o.c[0] - x.b.c[0], o.c[1] - x.b.c[1]) < 40)) continue;
      outB.push(x.b);
    }
    return outB;
  };
  const assign = (b: BuildingRef, role: string, label: string) => {
    taken.add(b);
    b.f.properties.role = role;
    b.f.properties.label = label;
    out.point('blabel', b.c, { name: label, role });
  };
  const ordinary = (b: BuildingRef) => {
    const k = wards[b.ward].kind;
    return k === 'ward' || k === 'rich' || k === 'counting' || k === 'slum' || k === 'forge' || !wards[b.ward].inside;
  };
  const inKind = (k: WardKind) => (b: BuildingRef) => wards[b.ward].kind === k;
  const centresOf = (k: WardKind) => wards.map((w) => (w.kind === k ? w.c : null)).filter((c): c is Pt => !!c);
  const onStreet = (d: number) => (b: BuildingRef) => ordinary(b) && n.streets.some((s) => distToLine(s.pts, b.c[0], b.c[1]) < d);
  const plaza = wards.findIndex((w) => w.kind === 'plaza');
  const plazaC = plaza >= 0 ? wards[plaza].c : [0, 0] as Pt;
  const temple = wards.findIndex((w) => w.kind === 'temple');
  const harbour = wards.map((w, i) => (w.kind === 'harbour' ? i : -1)).filter((i) => i >= 0);

  // Inns at the gates, taverns along the main streets: in the larger buildings, with room for a
  // taproom, a kitchen and rooms behind (from play, 8 December 2026: they were often the smallest).
  const roomyMin = Math.max(120, sizes[Math.floor(sizes.length * 0.8)] ?? 0);
  const roomy = (b: BuildingRef) => sizeOf(b) >= roomyMin;
  const roomyFirst = (pts: Pt[], filter: (b: BuildingRef) => boolean, count: number, maxD = Infinity) => {
    const got = nearestTo(pts, (b) => filter(b) && roomy(b), count, maxD);
    for (const b of got) taken.add(b);
    const more = got.length < count ? nearestTo(pts, filter, count - got.length, maxD) : [];
    for (const b of got) taken.delete(b);
    return [...got, ...more];
  };
  /**
   * An inn or a tavern takes in the house beside it in its row where that makes it larger (a
   * building as wide as both, square to the first), so that it has room for a taproom and the rooms
   * behind: up to `want` m², while nothing else of the plan stands in the way.
   */
  const widen = (b: BuildingRef, want: number) => {
    for (let round = 0; round < 2 && sizeOf(b) < want; round++) {
      const q = n.out.ringOf(b.f);
      if (q.length < 3) return;
      // The building's own axes: along its longest edge, and across.
      let ux = 1, uy = 0, best = 0;
      for (let i = 0; i < q.length; i++) {
        const a = q[i], c = q[(i + 1) % q.length], l = DMath.hypot2(c[0] - a[0], c[1] - a[1]);
        if (l > best) {
          best = l;
          ux = (c[0] - a[0]) / l;
          uy = (c[1] - a[1]) / l;
        }
      }
      const box = (pts: Pt[]) => {
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (const p of pts) {
          const u = p[0] * ux + p[1] * uy, v = -p[0] * uy + p[1] * ux;
          u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
        }
        const at = (u: number, v: number): Pt => [u * ux - v * uy, u * uy + v * ux];
        return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)] as Pt[];
      };
      const near = (o: BuildingRef) => {
        const r = n.out.ringOf(o.f);
        return r.some((p) => q.some((a, i) => distToSeg(p[0], p[1], a, q[(i + 1) % q.length]) < 1.6));
      };
      const cands = n.buildings.filter((o) => o !== b && !taken.has(o) && ordinaryHouse(o) && DMath.hypot2(o.c[0] - b.c[0], o.c[1] - b.c[1]) < 30 && near(o));
      let done = false;
      for (const o of cands.sort((x, y) => sizeOf(x) - sizeOf(y))) {
        const merged = box([...q, ...n.out.ringOf(o.f)]);
        const am = Math.abs(area(merged));
        // Only a snug fit: the two fill most of the new box, and nothing else of the plan lies in it.
        if (am > (sizeOf(b) + sizeOf(o)) * 1.3) continue;
        const clear = n.buildings.every((x) => x === b || x === o || !n.out.ringOf(x.f).some((p) => pointInPoly(merged, p[0], p[1]))) && n.streets.every((st) => !st.pts.some((p) => pointInPoly(merged, p[0], p[1])));
        if (!clear) continue;
        n.out.setRing(b.f, merged);
        sizeMemo.delete(b.f);
        n.out.remove(o.f);
        taken.add(o);
        done = true;
        break;
      }
      if (!done) return;
    }
  };
  const ordinaryHouse = (o: BuildingRef) => !o.f.properties.role && !o.f.properties.use && !o.f.properties.label;
  for (const b of roomyFirst(n.gates, onStreet(30), Math.max(1, Math.round(P / 3000) + 1))) {
    widen(b, n.town ? 200 : 260);
    assign(b, 'inn', innName(names.rng(`${key}:inn${b.f.properties.bid}`)));
  }
  for (const b of roomyFirst([plazaC], onStreet(40), Math.round(P / 2500) + (n.town ? 0 : 1))) {
    widen(b, 180);
    assign(b, 'tavern', innName(names.rng(`${key}:tav${b.f.properties.bid}`)));
  }
  // ---- Themes ----
  const theme = n.theme;
  if (theme === 'merchant') {
    // Counting houses in their quarter, and the halls of the great merchant companies.
    const cq = centresOf('counting');
    for (const b of nearestTo(cq.length ? cq : [plazaC], (x) => ordinary(x) && big(x), n.town ? 1 : 2 + Math.floor(rnd() * 3), 300)) {
      assign(b, 'countinghouse', unique(() => pick(rnd, [`${proper(`bank${b.f.properties.bid}`)} Bank`, `the ${proper(`bank${b.f.properties.bid}`)} Counting House`, `House of ${proper(`bank${b.f.properties.bid}`)}`])));
    }
    for (const b of nearestTo([plazaC], (x) => ordinary(x) && big(x), n.town ? 1 : 2, 260)) {
      assign(b, 'guildhall', unique(() => pick(rnd, ['Drapers\' Hall', 'Vintners\' Hall', 'Grocers\' Hall', 'Mercers\' Hall', 'Spicers\' Hall', 'the Staple Hall', 'Furriers\' Hall'])));
    }
  }
  if (theme === 'pilgrim' || n.holy) {
    // Inns for the pilgrims round the temple.
    const t = wards.findIndex((w) => w.kind === 'temple');
    const at = t >= 0 ? [wards[t].c] : [plazaC];
    for (const b of roomyFirst(at, onStreet(60), theme === 'pilgrim' ? 3 + Math.floor(rnd() * 3) : 1, 400)) {
      assign(b, 'inn', unique(() => pick(rnd, ['the Pilgrims\' Rest', 'the Palmer\'s Staff', 'the Scallop Shell', 'the Pilgrim\'s Lantern', 'the Holy Lamb', 'the Seven Stars', 'the Mitre', 'the Pardoner\'s Inn'])));
    }
  }
  if (theme === 'thieves') {
    // A rookery's dives and fences.
    const sl = centresOf('slum');
    const at = sl.length ? sl : [plazaC];
    for (const b of roomyFirst(at, ordinary, 2 + Math.floor(rnd() * 2), 400)) assign(b, 'tavern', innName(names.rng(`${key}:dive${b.f.properties.bid}`)));
    for (const b of nearestTo(at, ordinary, 2, 400)) assign(b, 'pawnshop', 'Pawnshop');
  }
  if (theme === 'forge') {
    // The forge quarter: smithies and foundries along every street.
    const fq = n.buildings.filter((b) => !taken.has(b) && inKind('forge')(b));
    // Only a few are lettered on the plan; the rest show their trade inside.
    fq.forEach((b, k) => {
      if (k % 3 === 2) return;
      const [role, label] = k % 3 === 0 ? ['foundry', 'Foundry'] : ['smithy', pick(rnd, ['Smithy', 'Armourer', 'Bladesmith', 'Locksmith'])];
      if (k % 3 === 0 && k < 9) assign(b, role, label);
      else {
        taken.add(b);
        b.f.properties.role = role;
        b.f.properties.label = label;
      }
    });
  }

  // Civic buildings by the market.
  if (plaza >= 0) {
    const hall = nearestTo([plazaC], ordinary, 1, 140);
    if (hall[0]) assign(hall[0], 'townhall', n.town ? 'Moot Hall' : 'Town Hall');
    if (!n.town && !n.noGuilds) {
      const guild = nearestTo([plazaC], (b) => ordinary(b) && big(b), 1, 220);
      if (guild[0]) assign(guild[0], 'guildhall', pick(rnd, ['Merchants\' Guildhall', 'Merchants\' Hall', 'the Exchange']));
    }
  }
  // A university: its great hall near the temple or market, and colleges around it.
  if ((n.university || theme === 'mages') && !n.town) {
    const at = temple >= 0 ? wards[temple].c : plazaC;
    const main = nearestTo([at], (b) => ordinary(b) && big(b), 1, 400);
    if (main[0]) {
      assign(main[0], 'university', `the University${n.place ? ` of ${n.place}` : ''}`);
      const nCol = 2 + Math.floor(rnd() * 3);
      for (const b of nearestTo([main[0].c], (x) => ordinary(x) && big(x), nCol, 260)) assign(b, 'college', unique(() => `${pick(rnd, ['St', 'King\'s', 'Queen\'s', 'Old', 'New', 'High', proper(`col${b.f.properties.bid}`)])} ${pick(rnd, ['College', 'Hall', 'House'])}`.replace(/^St /, `St ${proper(`saint${b.f.properties.bid}`)}'s `)));
    }
  }
  // Guilds: more of them the larger the city (a town has at most one).
  if (!n.noGuilds && P >= 4000) {
    const count = (n.town ? (rnd() < 0.5 ? 1 : 0) : P < 10000 ? 2 : P < 20000 ? 3 + Math.floor(rnd() * 2) : 4 + Math.floor(rnd() * 3)) + (theme === 'mages' ? 1 : 0);
    const pool = GUILDS.filter((g) => P >= g.minPop || (g.id === 'mages' && (n.university || theme === 'mages')));
    const chosen: (typeof GUILDS)[number][] = [];
    const must = theme === 'mages' ? ['mages', 'alchemists'] : theme === 'forge' ? ['smiths'] : theme === 'fortress' ? ['warriors'] : [];
    for (const id of must) {
      const g = GUILDS.find((x) => x.id === id)!;
      if (pool.includes(g)) pool.splice(pool.indexOf(g), 1);
      chosen.push(g);
    }
    for (let t = 0; t < 30 && chosen.length < count && pool.length; t++) {
      const tot = pool.reduce((a, g) => a + g.w, 0);
      let x = rnd() * tot;
      const g = pool.find((q) => (x -= q.w) < 0) ?? pool[0];
      pool.splice(pool.indexOf(g), 1);
      chosen.push(g);
    }
    const rich = wards.map((w, i) => (w.kind === 'rich' ? i : -1)).filter((i) => i >= 0);
    const garrisonW = wards.findIndex((w) => w.kind === 'garrison' || w.kind === 'citadel');
    for (const g of chosen) {
      const anchor: Pt[] = g.at === 'gate' && n.gates.length ? n.gates
        : g.at === 'rich' && rich.length ? rich.map((i) => wards[i].c)
          : g.at === 'harbour' && harbour.length ? harbour.map((i) => wards[i].c)
            : g.at === 'garrison' && garrisonW >= 0 ? [wards[garrisonW].c]
              : [plazaC];
      const b = nearestTo(anchor, (x) => ordinary(x) && big(x), 1, 500)[0];
      if (b) assign(b, `guild:${g.id}`, pick(rnd, g.label));
    }
  }
  if (!n.town && (temple >= 0 || plaza >= 0)) {
    const lib = nearestTo([temple >= 0 ? wards[temple].c : plazaC], ordinary, 1, 250);
    if (lib[0]) assign(lib[0], 'library', pick(rnd, ['Library', 'Archive', 'Scriptorium']));
  }
  // Trades.
  const trades: [string, string, number, (b: BuildingRef) => boolean][] = [
    ['smithy', 'Smithy', Math.round(P / 4000) + 1, onStreet(60)],
    ['bakery', 'Bakery', Math.round(P / 3000) + 1, ordinary],
    ['apothecary', 'Apothecary', Math.round(P / 7000) + 1, ordinary],
    ['pawnshop', 'Pawnshop', n.town ? 0 : Math.round(P / 9000) + 1, ordinary],
    ['tailor', 'Tailor', Math.round(P / 8000), ordinary],
    ['butcher', 'Butcher', Math.round(P / 6000), ordinary],
    ['stables', 'Stables', Math.min(2, n.gates.length), onStreet(80)],
    ['bathhouse', 'Bathhouse', n.town ? 0 : 1, ordinary],
  ];
  for (const [role, label, count, filter] of trades) {
    if (count <= 0) continue;
    const anchor = role === 'stables' || role === 'smithy' ? n.gates : [plazaC, ...n.gates];
    const list = nearestTo(anchor, filter, count, role === 'stables' ? 220 : Infinity);
    for (const b of list) assign(b, role, label);
  }
  // Jewellers (the game's docs/design/crafting.md, Jewellery): in a city's rich quarter (or by its
  // plaza), one to each fifteen thousand or so; a big town one.
  const jewellers = n.town ? (P >= 5000 ? 1 : 0) : Math.round(P / 15000) + 1;
  if (jewellers > 0) {
    const richW = wards.map((w, i) => (w.kind === 'rich' ? i : -1)).filter((i) => i >= 0);
    for (const b of nearestTo(richW.length ? richW.map((i) => wards[i].c) : [plazaC], ordinary, jewellers, 600)) assign(b, 'jeweller', 'Jeweller');
  }
  if (harbour.length) {
    for (const b of nearestTo(harbour.map((i) => wards[i].c), (b) => harbour.includes(b.ward), 2)) assign(b, 'chandlery', rnd() < 0.5 ? 'Chandlery' : 'Fishmonger');
  }
  // Barracks fill the garrison ward.
  const garrison = wards.findIndex((w) => w.kind === 'garrison');
  if (garrison >= 0) {
    for (const b of n.buildings) if (b.ward === garrison && !taken.has(b)) b.f.properties.role = 'barracks';
  }
  hospital(n, taken, big, ordinary, temple >= 0 ? wards[temple].c : plazaC, assign, proper);
  if (n.deep) deepLabels(n);
}

/** A deep people's inns, by what they hold dear (shadow elves: silence and spiders; gnomes: luck and lamps). */
const DEEP_INN: Record<string, [string[], string[]]> = {
  shadowelf: [['Silent', 'Veiled', 'Black', 'Violet', 'Whispering', 'Silver', 'Pale', 'Hidden', 'Moonless', 'Sleeping', 'Crimson'], ['Web', 'Spider', 'Lantern', 'Pool', 'Blade', 'Moth', 'Thread', 'Mirror', 'Orchid', 'Chalice', 'Mask', 'Serpent']],
  deepgnome: [['Lucky', 'Glimmering', 'Merry', 'Crooked', 'Tinkering', 'Deep', 'Burrowing', 'Clever', 'Gleaming', 'Hollow', 'Drowsy'], ['Pick', 'Lamp', 'Gem', 'Mole', 'Cog', 'Geode', 'Lantern', 'Mushroom', 'Tunnel', 'Crystal', 'Bellows', 'Pebble']],
  '': [['Glowing', 'Dripping', 'Deep', 'Blind', 'Quiet', 'Lost', 'Pale', 'Hollow'], ['Cap', 'Lamp', 'Stone', 'Pool', 'Crab', 'Beetle', 'Shaft', 'Stalactite']],
};
/** The halls of a deep city's guilds, by the guild (its kind of work, as the deep folk name it). */
const DEEP_GUILD: Record<string, string[]> = {
  adventurers: ['the Delvers\' Hall', 'the Hall of the Lost Ways'], warriors: ['the Hall of Blades', 'the House of the Spear'],
  cartographers: ['the Hall of Ways', 'the Tunnel-Wardens\' Hall'], alchemists: ['the Spore-Wrights\' Hall', 'the House of Tinctures'],
  mages: ['the Conclave of Shadows', 'the Hall of the Dark Art'], masons: ['the Stonecutters\' Hall', 'the Hall of the Chisel'],
  smiths: ['the Forge Hall', 'the Hall of the Anvil'], weavers: ['the Silk-Weavers\' Hall', 'the Hall of the Loom'],
  physicians: ['the House of Menders', 'the Hall of Poultices'], vintners: ['the Brewers\' Hall', 'the Hall of the Cask'],
};
const DEEP_HALL: Record<string, string[]> = {
  shadowelf: ['the Court of Whispers', 'the House of the Council', 'the Matrons\' Hall'],
  deepgnome: ['the Moot Burrow', 'the Council Warren', 'the Hall of the Burrow-Wardens'],
  '': ['the Council Hall'],
};
/** Places lettered as the land letters them, and as a city of the deep does instead. */
const DEEP_PLACE: [RegExp, string[]][] = [
  [/^(Fish Market|Market Square|the Market|.+ Market|Corn Market|High Market)$/, ['the Fungus Market', 'the Lamp Market', 'the Spore Market', 'the Deep Market']],
  [/^(.+ Gardens|the Green|.+ Park|the Commons)$/, ['the Glowing Garden', 'the Cap Grove', 'the Spore Garden']],
  [/^(.+ Cemetery|the Graveyard|.+ Burial Ground|the Old Cemetery)$/, ['the Ossuary', 'the Bone Vaults', 'the Silent Niches']],
  [/^(the Citadel|.+ Castle|Castle .+|the Keep)$/, ['the Spire', 'the Inner Hold', 'the High House']],
  [/^(the Garrison|the Barracks|.+ Barracks|the Garrison Ward|Soldiers' Quarter)$/, ['the Wardens\' Halls', 'the Guard Warren']],
  [/^(Cathedral Close|Temple Quarter|the Holy Quarter)$/, ['the Temple Quarter', 'the Shrine Ways']],
  [/^(Riverside|Fishertown|the Strand|Waterside|Harbour Quarter|the Docklands)$/, ['the Waterside', 'the Pool Ways']],
  [/^(the Rookery|Lower Town|the Warrens|the Shambles|the Sinks)$/, ['the Low Tunnels', 'the Dregs', 'the Undercroft']],
  [/^(Castle Quarter|Castle Ward|the Castlegate)$/, ['the Spire Quarter']],
  [/^(Noble Quarter|Gold Ward|the Lords' Quarter|the Heights)$/, ['the Matrons\' Quarter', 'the High Ways']],
  [/^(Market Quarter|Old Town|the Chepe)$/, ['the Market Ways', 'the Old Warren']],
  [/^(Tanners' Quarter|Dyers' Row|Fullers' Ward)$/, ['the Dyers\' Ways', 'the Tanners\' Tunnels']],
  [/^.+ End$/, ['the Outer Ways', 'the Far Tunnels', 'the Edge Ways']],
];

/**
 * A city of the deep (docs/design/underworld.md, U3: its inns and guilds were the land's): its inns
 * and taverns named as its people name them, its guilds' halls, its council's hall and its house of
 * healing, and the land's market squares, greens, graveyards and quarters lettered as the deep
 * folk would. Drawn from generators of their own, so the plan itself is as it was.
 */
function deepLabels(n: CityNaming): void {
  const people = n.deep ?? '';
  const inn = DEEP_INN[people] ?? DEEP_INN[''];
  const hall = DEEP_HALL[people] ?? DEEP_HALL[''];
  const renamed = new Map<string, string>(), used = new Set<string>();
  const unique = (make: () => string) => {
    let x = make();
    for (let t = 0; t < 6 && used.has(x); t++) x = make();
    used.add(x);
    return x;
  };
  for (const b of n.buildings) {
    const role = String(b.f.properties.role ?? ''), old = b.f.properties.label;
    if (!role || typeof old !== 'string') continue;
    const r = n.names.rng(`${n.key}:deep:${b.f.properties.bid}`);
    let label: string | null = null;
    if (role === 'inn' || role === 'tavern') label = unique(() => `The ${pick(r, inn[0])} ${pick(r, inn[1])}`);
    else if (role.startsWith('guild:')) label = unique(() => pick(r, DEEP_GUILD[role.slice(6)] ?? [`the ${role.slice(6)[0].toUpperCase()}${role.slice(7)}' Hall`]));
    else if (role === 'townhall') label = pick(r, hall);
    else if (role === 'guildhall') label = unique(() => pick(r, ['the Traders\' Hall', 'the Exchange of the Deep', 'the Hall of Bargains']));
    else if (role === 'hospital') label = pick(r, ['the House of Menders', 'the Healing Pools', 'the Quiet Halls']);
    // (No horses below: the riding lizards and pack beetles are penned.)
    else if (role === 'stables') label = pick(r, ['Lizard Pens', 'Beast Pens', 'Beetle Stalls']);
    if (!label) continue;
    b.f.properties.label = label;
    renamed.set(`${role}|${old}`, label);
  }
  for (const f of n.out.features) {
    const k = f.properties.kind;
    if (k === 'blabel') {
      const to = renamed.get(`${f.properties.role}|${f.properties.name}`);
      if (to) f.properties.name = to;
    } else if (k === 'dlabel' || k === 'qlabel') {
      const name = String(f.properties.name ?? '');
      const hit = DEEP_PLACE.find(([re]) => re.test(name));
      if (!hit) continue;
      const r = n.names.rng(`${n.key}:deepplace:${name}`);
      f.properties.name = unique(() => hit[1][Math.floor(r() * hit[1].length) % hit[1].length]);
    }
  }
}

/**
 * A hospital (backlog W12): in a city, and a town of 3,000 or more, a house where the sick and
 * the hurt are cared for, named as its culture keeps it: a temple's house of healing (in a holy
 * town, or where the faith keeps the sick), a hospital of the town (often under a saint), or an
 * infirmary. It stands near the temple, or else the market, in one of the larger buildings not
 * already taken. Drawn from a generator of its own, so the rest of the plan is as it was.
 */
function hospital(
  n: CityNaming, taken: Set<BuildingRef>, big: (b: BuildingRef) => boolean, ordinary: (b: BuildingRef) => boolean, at: Pt,
  assign: (b: BuildingRef, role: string, label: string) => void, proper: (k: string) => string,
): void {
  if (n.town && n.population < 3000) return;
  const r = n.names.rng(`${n.key}:hospital`);
  const cands = n.buildings.filter((b) => !taken.has(b) && ordinary(b) && big(b) && b.f.geometry.type === 'Polygon')
    .map((b) => ({ b, d: DMath.hypot2(b.c[0] - at[0], b.c[1] - at[1]) }))
    .filter((x) => x.d < 450)
    .sort((a, b) => a.d - b.d);
  const b = cands[Math.min(cands.length - 1, Math.floor(r() * 3))]?.b;
  if (!b) return;
  const faith = n.holy || n.theme === 'pilgrim' || r() < 0.3;
  const saint = `St ${proper('hospital-saint')}`;
  const label = faith
    ? (['the House of Healing', 'the Hospice', `the Hospice of ${saint}`, 'the Almonry', 'the Sisters\' Infirmary'] as const)[Math.floor(r() * 5)]
    : n.town
      ? (['the Infirmary', 'the Town Infirmary', 'the Spital', `${proper('hospital-name')} Infirmary`] as const)[Math.floor(r() * 4)]
      : (['the Hospital', `the Hospital of ${saint}`, `${saint}'s Hospital`, `${proper('hospital-name')} Hospital`, 'the Great Infirmary'] as const)[Math.floor(r() * 5)];
  assign(b, 'hospital', label);
}

/** A spot inside a ward for its label: the centroid pulled toward the ward's widest part. */
export function labelSpot(w: { poly: Poly; c: Pt }): Pt {
  return w.poly.length >= 3 ? centroid(w.poly) : w.c;
}
