/**
 * The traders between the markets, day by day, and the realms' harvests (docs/design/economy.md, E3
 * and E4): pure reckonings, the same in the worker (where the game sends them, off the main thread)
 * and in the game (game/economy/markets.ts, game/economy/realms.ts: where there is no worker, as in the tests).
 *
 * - **A day's trade** (`carryDay`): where a good is dearer in one market than in its neighbour by
 *   more than the carrying, the toll and the bandits' risk, a share of it goes across, so a glut or a
 *   want spreads to the country about. It works on a market's stock against its target, through
 *   `CarryCtx`, so the game and the worker each give it their own.
 * - **A trade snapshot** (`TradeSnapshot`): what the worker needs of the game's state to reckon the
 *   days' trade itself: the stocks moved, what the world's events do to each market, the realms at
 *   war and their relations on the ways. It answers with how much each stock moved.
 * - **The harvest** of a realm (`harvestOf`) from the weather of its growing season.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { DMath } from '@worldforge/core/dmath';
import { weatherAt } from '@worldforge/core/weather/weather';
import { GOODS, LAND_KM, NG, SEA_KM_COST, TOLL } from '../actors/data/goods';
import type { MarketNode, RealmNode } from './protocol';

/** How the price answers the stock: (stock)^-STOCK_K, within bounds. */
export const STOCK_K = 0.7, STOCK_LO = 0.5, STOCK_HI = 2.5;
/** Trade between a moved market and its neighbours: the price gap past the costs that sets it going, how much of the gap a day closes, the most a day moves (of a target). */
export const CARRY_FROM = 0.01, CARRY_RATE = 0.3, CARRY_MOST = 0.05;
/** A way's chance of bandits a month; a town poorer than this doubles it; their risk, as a share of a good's price. */
export const BANDIT_MONTH = 0.015, BANDIT_POOR = 35, BANDIT_COST = 0.15;
/** The fewest people a market's targets are reckoned for (a hamlet still keeps a sack of grain). */
export const LEAST_PEOPLE = 100;

/** How a stock against its target moves a price (half to two and a half times). */
export const stockFactor = (stock: number): number => Math.min(STOCK_HI, Math.max(STOCK_LO, DMath.pow(Math.max(0.01, stock), -STOCK_K)));

/** A good's target stock in a market (kg): so many days of its people's use. */
export function targetOf(m: MarketNode, k: number): number {
  const g = GOODS[k];
  return Math.max(LEAST_PEOPLE, m.pop) * g.use * g.days;
}

/** Whether bandits are on a way this month (E4): more where a town at either end is poor, and where either realm is at war. */
export function banditsOn(seed: string, i: number, j: number, month: number, poor: boolean, war: boolean): boolean {
  const p = BANDIT_MONTH * (poor ? 2 : 1) * (war ? 3 : 1);
  return (hashString(`${seed}#bandits#${Math.min(i, j)}|${Math.max(i, j)}#${month}`) % 1e6) / 1e6 < p;
}

/** The toll on a way between two realms by their relation, in hundredths (-1: shut, at war). */
export const tollOf = (kind: string): number => (kind === 'war' ? -1 : Math.round((TOLL[kind] ?? TOLL.neutral) * 100));

/** What the world's events do to a market's prices, as the trade sees it. */
export interface TradeMods {
  f: Float32Array;
  /** All its prices multiplied by (a thinned coin): set aside, as the traders reckon in silver. */
  price: number;
  /** Whether the world's events move it at all (then it trades even unmoved). */
  any: boolean;
}

/** What a day's trade works on (the game's markets, or the worker's copy of a snapshot of them). */
export interface CarryCtx {
  nodes: MarketNode[];
  /** The markets to trade from: those moved, and those the world's events move. */
  busy: Iterable<number>;
  stock(i: number): Float32Array | undefined;
  shift(i: number, k: number, by: number): void;
  mods(i: number): TradeMods;
  /** A way's toll and bandits' risk today, as a share of a good's price (null: shut). */
  way(i: number, nb: MarketNode['nb'][number]): number | null;
}

/** A day's trade between the busy markets and their neighbours (see above). */
export function carryDay(c: CarryCtx): void {
  const nodes = c.nodes;
  // (A good's price there now, in silver, with the stock as it stands, read afresh as the day's trade moves it.)
  const price = (j: number, k: number, md: TradeMods) => {
    const base = nodes[j].f[k];
    if (!base) return 0;
    return (base * md.f[k] * stockFactor(c.stock(j)?.[k] ?? 1)) / md.price;
  };
  for (const i of c.busy) {
    const m = nodes[i];
    if (!m || m.tier === 'village') continue;
    const vm = c.stock(i), mm = c.mods(i), fm = mm.f, qm = mm.price;
    for (const nb of m.nb) {
      const j = nb[0], o = nodes[j];
      if (!o) continue;
      const perKg = (nb[2] ? SEA_KM_COST : LAND_KM) * nb[1];
      const vo = c.stock(j), mo = c.mods(j), fo = mo.f, qo = mo.price;
      // (The way's toll and risk, reckoned once, when first wanted; null: shut.)
      let toll: number | null | undefined;
      for (let k = 0; k < NG; k++) {
        // (Where neither has moved off its balance in this good, nor do the world's events set them apart, the seed's trade holds.)
        if (Math.abs((vm?.[k] ?? 1) - 1) < 0.005 && Math.abs((vo?.[k] ?? 1) - 1) < 0.005 && Math.abs(fm[k] / qm - fo[k] / qo) < 0.005) continue;
        const pm = price(i, k, mm), po = price(j, k, mo);
        if (!pm || !po) continue;
        if (toll === undefined) toll = c.way(i, nb);
        if (toll === null) break;
        const over = Math.abs(pm - po) - (perKg / GOODS[k].base + toll);
        if (over < CARRY_FROM) continue;
        const dearM = pm > po, dear = dearM ? i : j, cheap = dearM ? j : i;
        const share = Math.min(CARRY_MOST, (CARRY_RATE * over) / (dearM ? pm : po));
        c.shift(dear, k, share);
        c.shift(cheap, k, -Math.min(CARRY_MOST, (share * targetOf(nodes[dear], k)) / targetOf(nodes[cheap], k)));
      }
    }
  }
}

/** A stock moved by a share of its target (within a twentieth and five times). */
export function shiftIn(v: Float32Array, k: number, by: number): void {
  v[k] = Math.min(5, Math.max(0.05, v[k] + by));
}

/**
 * What the worker needs to reckon days of trade (see above): by the markets' places in the list,
 * the stocks moved; what the world's events do to the prices of each realm's markets, and to those
 * set apart (a border, a sickness); each market's condition now; the realms at war; and the
 * relations of the realms on the ways (all but those within a realm).
 */
export interface TradeSnapshot {
  seed: string;
  month: number;
  /** Days of trade to reckon. */
  days: number;
  moved: [number, Float32Array][];
  realmMods: [number, Float32Array, number, boolean][];
  marketMods: [number, Float32Array, number, boolean][];
  cond: Float32Array;
  /** The markets whose roads a great foe's men sit on (game/story/menaces.ts). */
  beset?: number[];
  atWar: number[];
  kinds: [number, number, string][];
  /** The towns another realm's than the seed's (game/war/campaigns.ts): by index, whose. */
  taken?: [number, number][];
  /** Markets that are not the seed's (game/home/village.ts), after the seed's in the list, each with its ways. */
  added?: MarketNode[];
  /** The realms not yet known to the game: the tolls are the seed's, on the ways. */
  seedTolls: boolean;
}

/** Reckons a snapshot's days of trade over a world's markets; returns how much each stock moved (by market, a share of its target for each good). */
export function tradeDays(seeded: MarketNode[], s: TradeSnapshot): [number, Float32Array][] {
  const taken = new Map(s.taken ?? []), nodes = taken.size || s.added?.length ? seeded.map((m, i) => (taken.has(i) ? { ...m, realm: taken.get(i)! } : m)) : seeded;
  for (const m of s.added ?? []) {
    const i = nodes.push(m) - 1;
    for (const [j, km, sea, toll] of m.nb) if (nodes[j]) nodes[j] = { ...nodes[j], nb: [...nodes[j].nb, [i, km, sea, toll]] };
  }
  const stock = new Map<number, Float32Array>(s.moved.map(([i, v]) => [i, new Float32Array(v)]));
  const before = new Map<number, Float32Array>(s.moved.map(([i, v]) => [i, new Float32Array(v)]));
  const ones = new Float32Array(NG).fill(1);
  const plain: TradeMods = { f: ones, price: 1, any: false };
  const byRealm = new Map(s.realmMods.map(([r, f, price, any]) => [r, { f, price, any }]));
  const byMarket = new Map(s.marketMods.map(([i, f, price, any]) => [i, { f, price, any }]));
  const mods = (i: number): TradeMods => byMarket.get(i) ?? byRealm.get(nodes[i]?.realm ?? -1) ?? plain;
  const war = new Set(s.atWar), beset = new Set(s.beset);
  const kinds = new Map(s.kinds.map(([a, b, k]) => [`${Math.min(a, b)}|${Math.max(a, b)}`, k]));
  const busy = new Set<number>(stock.keys());
  nodes.forEach((_, i) => {
    if (mods(i).any) busy.add(i);
  });
  const ctx: CarryCtx = {
    nodes, busy,
    stock: (i) => stock.get(i),
    shift: (i, k, by) => {
      let v = stock.get(i);
      if (!v) stock.set(i, (v = new Float32Array(NG).fill(1)));
      shiftIn(v, k, by);
    },
    mods,
    way: (i, nb) => {
      const a = nodes[i], b = nodes[nb[0]];
      // (As the game reckons a way's toll: by the realms' relation now; the seed's where the realms are not yet known.)
      const toll = s.seedTolls ? nb[3] : a.realm === b.realm ? 0 : a.realm < 0 || b.realm < 0 ? tollOf('neutral') : tollOf(kinds.get(`${Math.min(a.realm, b.realm)}|${Math.max(a.realm, b.realm)}`) ?? 'neutral');
      if (toll < 0) return null;
      const poor = s.cond[i] < BANDIT_POOR || s.cond[nb[0]] < BANDIT_POOR;
      return toll / 100 + (!nb[2] && (beset.has(i) || beset.has(nb[0]) || banditsOn(s.seed, i, nb[0], s.month, poor, war.has(a.realm) || war.has(b.realm))) ? BANDIT_COST : 0);
    },
  };
  for (let d = 0; d < s.days; d++) carryDay(ctx);
  const out: [number, Float32Array][] = [];
  for (const [i, v] of stock) {
    const was = before.get(i) ?? ones, dv = new Float32Array(NG);
    let any = false;
    for (let k = 0; k < NG; k++) {
      dv[k] = v[k] - was[k];
      if (dv[k] !== 0) any = true;
    }
    if (any) out.push([i, dv]);
  }
  return out;
}

// ---- Harvests (E4) ------------------------------------------------------------------------------

const YEAR_D = 365;
/** The growing season before the harvest (days), sampled every so many days. */
const GROW_D = 150, SAMPLE_D = 3;
/** How far the harvest falls from a summer too dry or too wet (by the log of its rain against the usual) or too cold. */
const RAIN_HURT = 0.9, RAIN_EASE = 0.15, COLD_HURT = 0.12, HEAT_HURT = 0.06;
export const HARVEST_LO = 0.45, HARVEST_HI = 1.25;

/** The game's day of the harvest for a realm, the latest on or before a day: late August in the north, early March in the south. */
export function harvestDay(r: RealmNode, day: number, startDoy: number): number {
  const hd = r.lat >= 0 ? (240 - startDoy + YEAR_D) % YEAR_D : (60 - startDoy + YEAR_D) % YEAR_D;
  return day - ((((day - hd) % YEAR_D) + YEAR_D) % YEAR_D);
}

/** The rain (mm, summed over the samples) and mean warmth of a realm's growing season ending on a day. */
function season(seed: string, r: RealmNode, end: number, startDoy: number): { rain: number; temp: number } {
  const ws = hashString(`weather|${seed}`), place = { lon: r.lon, lat: r.lat, ...r.clim }, clock = { startDoy };
  let rain = 0, temp = 0, n = 0;
  for (let d = end - GROW_D; d < end; d += SAMPLE_D) {
    // Morning, noon and evening of the day, for its rain.
    for (const h of [6, 12, 18]) {
      const w = weatherAt(ws, place, clock, d * 24 + h);
      rain += w.rainMm;
      if (h === 12) {
        temp += w.tempC;
        n++;
      }
    }
  }
  return { rain, temp: temp / Math.max(1, n) };
}

/**
 * How a realm's harvest of a day went (1 a usual one, from 0.45 to 1.25): its growing season's rain
 * and warmth against the same months a year before and after.
 */
export function harvestOf(seed: string, r: RealmNode, day: number, startDoy: number): number {
  const now = season(seed, r, day, startDoy);
  const base = [season(seed, r, day - YEAR_D, startDoy), season(seed, r, day + YEAR_D, startDoy)];
  const baseRain = (base[0].rain + base[1].rain) / 2, baseTemp = (base[0].temp + base[1].temp) / 2;
  const wet = DMath.log(Math.max(1, now.rain + 5) / Math.max(1, baseRain + 5)), dT = now.temp - baseTemp;
  let h = 1.08 - RAIN_HURT * Math.max(0, Math.abs(wet) - RAIN_EASE) - COLD_HURT * Math.max(0, -dT - 0.8) - HEAT_HURT * Math.max(0, dT - 2);
  if (Math.abs(wet) < 0.08 && Math.abs(dT) < 0.6) h += 0.12;
  return Math.round(Math.min(HARVEST_HI, Math.max(HARVEST_LO, h)) * 100) / 100;
}

/** Every realm's harvest as of a day (each its own latest harvest day): by realm id, the day and how it went. */
export function harvestsAt(seed: string, realms: RealmNode[], day: number, startDoy: number): [number, number, number][] {
  return realms.map((r) => {
    const hd = harvestDay(r, day, startDoy);
    return [r.id, hd, harvestOf(seed, r, hd, startDoy)];
  });
}
