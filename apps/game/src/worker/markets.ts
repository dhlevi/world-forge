/**
 * The markets of the world as the seed makes them (docs/design/economy.md, E1 and E3): for every
 * town and city of the land, its realm, its condition, its ways to its neighbours, the goods it deals
 * in and what each costs there before anyone has bought or sold. The game keeps what has moved since
 * (game/economy/markets.ts).
 *
 * - **What the land about makes.** A market's own country is its barony: what the barony's land
 *   grows, mines and makes (core lore/economy.ts, `production`, its metals those its realm mines),
 *   for its people.
 * - **What it can get** of a good, a head of its people: what the world's trade brings (`reach`: at
 *   least a fifth, and nearly all for a good light and dear enough to carry the world over, as spices
 *   and silver are), and the rest its own country's (three parts in five) and its realm's (two).
 * - **The price before trade** is the world's usual price times how plentiful the good is there
 *   against the world: `(plenty)^-0.45`, from under half to nearly three times.
 * - **The ways** between markets are the roads between towns and the sea lanes between ports, with
 *   tolls between realms by their relation, shut between realms at war (`tradeWays`). Trade along
 *   them then settles the prices: wherever a good is dearer in one market than its neighbour by more
 *   than the carrying and the tolls, the two come together (`settle`).
 * - **The condition** (0 to 100) is the town's prosperity (core people/town.ts), with its realm's
 *   wars and seat counted.
 * - **What it deals in:** a town all but the luxuries its own country does not make (silver and
 *   gold it always has, as they go about as coin; a town of 5,000 or more has the rest from afar); a
 *   city, or a town of 8,000 or more, everything the world makes. (The world's villages are laid on
 *   the local map, not here: a village's market is made in play from the nearest town's,
 *   game/economy/markets.ts `villageOf`.)
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { DMath } from '@worldforge/core/dmath';
import { worldLore } from '@worldforge/core/lore/current';
import { production } from '@worldforge/core/lore/economy';
import { cultureId } from '@worldforge/core/lore/names';
import { baronyAt } from '@worldforge/core/export/gamedata';
import { townStats } from '@worldforge/core/people/town';
import { EVERYWHERE, FOOD, GOOD, GOODS, LAND_KM, NG, TOLL, wayCost } from '../actors/data/goods';
import type { MarketNode } from './protocol';
import { kmBetween } from '../util';
import { coarseSeaRoute, fineSeaRoute, type SeaRoute } from '@worldforge/core/gen/sea-route';
import { DetailSampler } from '@worldforge/core/gen/detail';

let forWorld: GeneratedWorld | null = null;
let list: MarketNode[] = [];

/**
 * What a market can get of a good: of what the world's trade does not bring (`reach`), its own
 * country's three parts in five and its realm's two; the trade between neighbours then levels it
 * further (`settle`).
 */
const LOCAL = 0.6, REALM = 0.4;
/** The world's trade's reach: at least a fifth for any good, nearly all for one cheap to carry for its worth. */
const REACH_LO = 0.2, REACH_K = 30;
/** How the price answers plenty: (plenty)^-K, within bounds. */
const K = 0.45, LO = 0.45, HI = 2.8;
/** Plenty below which a town does not deal in a luxury, and above which a village deals in what it makes. */
const TOWN_LUX = 0.5, VILLAGE_MAKES = 1.5;
/** A town of so many people deals in the luxuries brought from afar. */
const LUX_TOWN = 5000;
/** A town of so many people deals as a city does. */
const GREAT_TOWN = 8000;
/** The metals of the coin, dealt in every town. */
const COIN_METALS = ['silver', 'gold'];

/** Whether a culture is a warlike one: war is its glory, or its trade. */
const warlike = (ci: number): boolean => CULTURES[ci]?.ethos === 'bellicose' || !!CULTURES[ci]?.traditions?.some((t) => t === 'warriorCulture' || t === 'raiders');

export const plentyFactor = (plenty: number) => Math.min(HI, Math.max(LO, DMath.pow(Math.max(1e-6, plenty), -K)));

export function marketGraph(w: GeneratedWorld): MarketNode[] {
  if (forWorld === w) return list;
  forWorld = w;
  const lore = worldLore(w);
  const R = w.raster, P = w.politics;
  if (!lore) return (list = []);
  const L = lore.L, units = P.units;
  const seed = String(R.seed);
  const wpc = GOODS.map((g) => (L.worldOut[g.id] ?? 0) / Math.max(1, L.worldPeople));
  // How far the world's trade reaches a good (E3): a light, dear one is carried the world over and
  // costs much the same everywhere; a heavy, cheap one is had mostly from the country about.
  const reach = GOODS.map((g) => Math.min(1, REACH_LO + (1 - REACH_LO) / (1 + REACH_K * ((LAND_KM * 100) / g.base))));
  const local = new Map<number, number[]>();
  /** A barony's own output of each good, a head. */
  const countryOf = (b: number, metals: string[]): number[] => {
    let v = local.get(b);
    if (v) return v;
    const u = units[b];
    const pr = production(seed, { key: `mk${b}`, land: L.land(b), cul: cultureId(u.culture), people: u.people, townPop: u.pop, seatName: u.seatName });
    v = GOODS.map((g) => {
      const metal = ['silver', 'gold', 'copper', 'tin', 'gems'].includes(g.id);
      return metal && !metals.includes(g.id) ? 0 : (pr.out[g.id] ?? 0) / Math.max(1, u.people);
    });
    local.set(b, v);
    return v;
  };
  const roads = new Map<string, number>();
  for (const f of w.roads.features) for (const e of [f.properties.a, f.properties.b]) if (e) roads.set(e, (roads.get(e) ?? 0) + 1);
  list = [];
  for (const s of w.settlements) {
    if (s.delve || s.deep) continue;
    const b = baronyAt(w, s.lon, s.lat);
    const top = b >= 0 ? L.topOf[b] : -1;
    const econ = top >= 0 ? L.econ.get(top) : undefined;
    const realmPc = GOODS.map((g) => (econ && top >= 0 ? (econ.out[g.id] ?? 0) / Math.max(1, units[top].people) : 0));
    const own = b >= 0 ? countryOf(b, econ?.metals ?? []) : realmPc;
    const plenty = GOODS.map((_, k) => (wpc[k] > 0 ? ((1 - reach[k]) * (LOCAL * own[k] + REALM * realmPc[k]) + reach[k] * wpc[k]) / wpc[k] : 0));
    const c = Math.min(R.H - 1, Math.max(0, Math.floor(((90 - s.lat) / 180) * R.H))) * R.W + ((Math.floor(((s.lon + 180) / 360) * R.W) % R.W) + R.W) % R.W;
    const atWar = top >= 0 && L.wars.some((x) => x.end === undefined && (x.attackers.includes(top) || x.defenders.includes(top)));
    const stats = townStats({
      seed: R.seed, id: s.id, name: s.name ?? '', tier: s.tier, kind: s.kind, population: s.population, coastal: s.coastal, river: s.river, walls: s.walls,
      culture: s.culture ?? R.culture[c], minorities: [], atWar, gov: top >= 0 ? units[top].gov : 'none', capital: top >= 0 && units[top].seat === s.id, koppen: R.koppen[c], roads: roads.get(s.id) ?? 0, university: s.university,
    }), cond = stats.prosperity.value;
    const f = new Array<number>(NG).fill(0);
    GOODS.forEach((g, k) => {
      if (wpc[k] <= 0) return;
      const p = plenty[k];
      // (Silver and gold go about as coin, and a great town is as good as a city.)
      const big = s.tier === 'city' || (s.tier === 'town' && s.population >= GREAT_TOWN);
      // (A town deals in a luxury its own country makes, or if it is large enough to want one from afar.)
      const ownPlenty = (LOCAL * own[k] + REALM * realmPc[k]) / wpc[k];
      const deals = big || (s.tier === 'town' ? g.kind !== 'luxury' || ownPlenty >= TOWN_LUX || s.population >= LUX_TOWN || COIN_METALS.includes(g.id) : EVERYWHERE.includes(g.id) || p >= VILLAGE_MAKES);
      if (deals) f[k] = Math.round(plentyFactor(p) * 1000) / 1000;
    });
    list.push({ id: s.id, name: s.name ?? s.id, tier: s.tier, pop: s.population, lon: s.lon, lat: s.lat, realm: top, cond: Math.round(cond), f, food: 1, nb: [], ...(s.coastal ? { port: true, crime: Math.round(stats.crime.value) } : {}), ...(s.newWorld || R.newWorld?.[c] === 1 ? { nw: true } : {}), ...(s.colony ? { colony: true } : {}), ...(warlike(s.culture ?? R.culture[c]) ? { warlike: true } : {}), ...(top >= 0 && units[top].gov === 'thalassocracy' ? { sea: true } : {}), ...(econ?.metals.length ? { metals: [...econ.metals] } : {}) });
  }
  tradeWays(w, list, (a, b) => (a < 0 || b < 0 || a === b ? undefined : L.relation(a, b)?.kind));
  settle(list);
  // The staple food: what the people live on, the plentiest of the staples (bread in a land of rice is rice cakes).
  for (const m of list) m.food = Math.min(...FOOD.map((id) => m.f[GOOD.get(id)!] || HI));
  return list;
}

/** Km along a polyline of lon/lat points. */
function lineKm(pts: number[][]): number {
  let km = 0;
  for (let i = 1; i < pts.length; i++) km += greatKm(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  return km;
}
const greatKm = kmBetween;

/** A road's class as a carrier sees it: a track is slower and dearer going than a highway. */
const ROAD_KM: Record<string, number> = { major: 1, minor: 1.25, track: 1.7 };
/**
 * Sea lanes: each port to its nearest ports within this many km (straight), by a way across the
 * world's water (core gen/sea-route.ts) no longer than so many times the straight way, nor than
 * SEA_MAX_KM (from play, 16 December 2026: lanes had been drawn straight, across the land).
 */
const SEA_NEAR = 4, SEA_KM = 700, SEA_ROUNDABOUT = 2.2, SEA_MAX_KM = 1400;

/**
 * The ways goods go between markets (E3): the roads between towns (km along the road, a track counted
 * longer), and sea lanes between ports (each to its four nearest within 700 km), each with the toll
 * on it by the relation of the realms at its ends (-1: shut, at war).
 */
function tradeWays(w: GeneratedWorld, list: MarketNode[], rel: (a: number, b: number) => string | undefined): void {
  const index = new Map(list.map((m, i) => [m.id, i]));
  const toll = (a: MarketNode, b: MarketNode) => (a.realm === b.realm ? TOLL.same : TOLL[rel(a.realm, b.realm) ?? 'neutral'] ?? TOLL.neutral);
  const add = (i: number, j: number, km: number, sea: number) => {
    const t = Math.round(toll(list[i], list[j]) * 100);
    for (const [x, y] of [[i, j], [j, i]]) {
      const e = list[x].nb.find((n) => n[0] === y && n[2] === sea);
      if (e) e[1] = Math.min(e[1], km);
      else list[x].nb.push([y, Math.round(km), sea, t]);
    }
  };
  for (const f of w.roads.features) {
    const a = index.get(f.properties.a), b = index.get(f.properties.b);
    if (a === undefined || b === undefined || a === b) continue;
    add(a, b, lineKm(f.geometry.coordinates) * (ROAD_KM[f.properties.cls] ?? 1.25), 0);
  }
  const ports = list.map((m, i) => (m.port ? i : -1)).filter((i) => i >= 0);
  for (const i of ports) {
    const a = list[i];
    const near = ports.filter((j) => j !== i).map((j) => ({ j, km: greatKm(a.lon, a.lat, list[j].lon, list[j].lat) })).filter((x) => x.km <= SEA_KM).sort((x, y) => x.km - y.km).slice(0, SEA_NEAR);
    for (const x of near) {
      const b = list[x.j];
      if (b.nb.some((n) => n[0] === i && n[2] === 1)) continue;
      const way = coarseSeaRoute(w.raster, [a.lon, a.lat], [b.lon, b.lat], Math.min(SEA_MAX_KM, Math.max(x.km * SEA_ROUNDABOUT, x.km + 150)));
      if (way) add(i, x.j, way.km, 1);
    }
  }
}

/** Rounds of trade reckoned for the markets' prices to settle, and how far each closes a gap. */
const ROUNDS = 60, CLOSE = 0.8;

/**
 * The prices the trade between markets settles at (E3): wherever a good costs more in one market
 * than in its neighbour by more than the carrying and the tolls, traders carry it, and the two prices
 * come together (the smaller market's the more), round after round, until no way pays more than its
 * costs. A good one market does not deal in is not carried there.
 */
function settle(list: MarketNode[]): void {
  const size = list.map((m) => DMath.pow(Math.max(100, m.pop), 0.7));
  for (let round = 0; round < ROUNDS; round++) {
    let moved = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (const nb of a.nb) {
        const j = nb[0];
        if (j < i) continue;
        const b = list[j];
        for (let k = 0; k < NG; k++) {
          const pa = a.f[k], pb = b.f[k];
          if (!pa || !pb) continue;
          const c = wayCost(k, nb);
          if (c === null) continue;
          const gap = pb - pa, over = Math.abs(gap) - c;
          if (over <= 0.002) continue;
          const sh = over * CLOSE * Math.sign(gap), wa = size[i], wb = size[j];
          a.f[k] = pa + (sh * wb) / (wa + wb);
          b.f[k] = pb - (sh * wa) / (wa + wb);
          moved++;
        }
      }
    }
    if (!moved) break;
  }
  for (const m of list) for (let k = 0; k < NG; k++) if (m.f[k]) m.f[k] = Math.round(m.f[k] * 1000) / 1000;
}

/** Ships' courses already found, by the lane (from>to), for the world they were found in. */
const courses = new Map<string, SeaRoute | null>();
let coursesFor: GeneratedWorld | null = null;
let courseSampler: DetailSampler | null = null;

/**
 * A ship's course from one port to another on a sea lane (water.md, W4): the lane's way across the
 * world's water found again, then followed at the coast's own detail (core gen/sea-route.ts), round
 * headlands and islands as the travel map draws them. Null if there is no such lane, or no way.
 */
export function seaRouteOf(w: GeneratedWorld, from: string, to: string): SeaRoute | null {
  samplerOf(w);
  const key = `${from}>${to}`;
  if (courses.has(key)) return courses.get(key)!;
  const nodes = marketGraph(w), a = nodes.find((n) => n.id === from), b = nodes.find((n) => n.id === to);
  const lane = a && b ? a.nb.find((n) => nodes[n[0]] === b && n[2] === 1) : undefined;
  let route: SeaRoute | null = null;
  if (a && b && lane) {
    const coarse = coarseSeaRoute(w.raster, [a.lon, a.lat], [b.lon, b.lat], SEA_MAX_KM * 1.2);
    // At the coast's detail, about the world grid's way; failing that, further about it on a coarser
    // grid. A strait the world's grid finds open but the coast closes is no way: the lane is not sailed.
    if (coarse) route = fineSeaRoute(courseSampler!, coarse, { cellKm: coarse.km > 400 ? 2 : 1.2, corridorKm: 45 }) ?? fineSeaRoute(courseSampler!, coarse, { cellKm: 2.5, corridorKm: 140 });
  }
  courses.set(key, route);
  courses.set(`${to}>${from}`, route ? { pts: [...route.pts].reverse(), km: route.km } : null);
  return route;
}

/** The sampler of the coast's detail for a world. */
function samplerOf(w: GeneratedWorld): DetailSampler {
  if (coursesFor !== w) {
    courses.clear();
    coursesFor = w;
    courseSampler = new DetailSampler(w.raster);
  }
  return courseSampler!;
}

/** How far a ship of one's own may be sent at once (km by water). */
const OWN_MAX_KM = 4000;
/**
 * A course by water from anywhere to anywhere (water.md, W6c), as a lane's is found: null if there is no way, or no water
 * within some 20 km of where she is sent.
 */
export function seaCourseOf(w: GeneratedWorld, from: [number, number], to: [number, number]): SeaRoute | null {
  const sp = samplerOf(w), coarse = coarseSeaRoute(w.raster, from, to, OWN_MAX_KM);
  if (!coarse) return null;
  const long = coarse.km > 1200;
  const fine = fineSeaRoute(sp, coarse, { cellKm: long ? 4 : coarse.km > 400 ? 2 : coarse.km > 40 ? 1.2 : 0.6, corridorKm: 45 }) ?? fineSeaRoute(sp, coarse, { cellKm: long ? 6 : 2.5, corridorKm: 140 });
  return fine;
}

/** The nearest dry land to a place at sea, looked for in widening rings. */
export function landfallOf(w: GeneratedWorld, lon: number, lat: number, km: number): { lon: number; lat: number; km: number; name: string } | null {
  const sp = samplerOf(w), kx = 111.32 * Math.max(0.05, DMath.cos((lat * Math.PI) / 180)), ky = 110.57;
  for (let r = 0.2; r <= km; r += Math.max(0.25, r * 0.04)) {
    const n = Math.max(12, Math.min(96, Math.round((r * 2 * Math.PI) / 0.4)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI, x = lon + (DMath.cos(a) * r) / kx, y = lat + (DMath.sin(a) * r) / ky, h = sp.height(x, y);
      if (h > 1 && !sp.isWater(x, y, h)) return { lon: x, lat: y, km: r, name: '' };
    }
  }
  return null;
}
