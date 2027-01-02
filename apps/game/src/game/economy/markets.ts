/**
 * The markets in play (docs/design/economy.md, E1): the world's markets as the seed makes them
 * (worker/markets.ts), and what has moved since.
 *
 * - **Stock.** Each market holds each good it deals in at a target (so many days of its people's
 *   use: actors/data/goods.ts). What the wanderer buys there takes from it, and what they sell adds to it;
 *   a market's stock is kept as its share of the target (1: as it likes it). Day by day the stock goes
 *   back toward the target as the country about brings in and buys up (a twentieth of the way a day),
 *   so a market drained or glutted is itself again in a few weeks. Only markets that have moved are
 *   kept, and saved.
 * - **A good's price** there is the world's usual price times the market's price before trade (how
 *   plentiful the good is there) times how short or long its stock is: `(stock)^-0.7`, from half to
 *   two and a half times.
 * - **An item's price** follows the good it is made of by its share (actors/data/goods.ts, `itemGood`); the
 *   rest is the work in it, dearer where the market's condition is good (0.85 to 1.15 times).
 */
import type { ItemDef } from '../../actors/items/defs';
import { EVERYWHERE, FOOD, GOOD, GOODS, itemGood, NG, wayCost } from '../../actors/data/goods';
import { FIRE_FOOD, FIRE_TIMBER, FLOOD_FOOD, HAZARD_COND } from '../weather/hazards';
import { BANDIT_COST, BANDIT_POOR, banditsOn, carryDay, shiftIn, stockFactor, targetOf, tollOf, type CarryCtx, type TradeSnapshot } from '../../worker/trade';
import type { MarketNode } from '../../worker/protocol';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { bearing, cap, compassWord, kmBetween, PlaceGrid, listAnd } from '../../util';
import type { SessionWorld } from '../session';
import type { Game } from '../game';
import type { Travel } from '../travel/travel';
import type { Realms } from './realms';
import type { Epidemics } from '../sickness/epidemics';

/** How far back toward its target a market's stock goes in a day. */
export const RELAX = 1 / 20;
/** How near (km) a town must be for a village to take its prices; the people a village market serves. */
const VILLAGE_REACH_KM = 55, VILLAGE_PEOPLE = 300;
/** How far about (km) talk of bandits on the roads reaches. */
const BANDIT_NEWS_KM = 135;
/** A village deals in what the country makes plenty of: goods priced at this share of the usual or less. */
const VILLAGE_MAKES = 0.8;
/** What the world's events do to a market (E4). */
export interface Mods {
  /** Each good's price multiplied by. */
  f: Float32Array;
  /** Its condition moved by. */
  cond: number;
  /** Why, in words. */
  why: string[];
  any: boolean;
  /** All prices there multiplied by (a realm's coin thinned in war buys less: E5). */
  price: number;
  /** What work costs there multiplied by (hands short after many dead: H1). */
  wages: number;
}
/** How a harvest moves the staples' price (harvest^-K); what a war does to the prices of arms, food and luxuries. */
const HARVEST_K = 0.9, WAR_ARMS = 1.3, WAR_FOOD = 1.12, WAR_LUX = 0.9;
/** A murrain (H1): what it does to the price of cattle (their meat and hides) and of wool. */
const MURRAIN_CATTLE = 1.7, MURRAIN_WOOL = 1.2;
/** After many dead (H1): work dearer by this times the share dead (at most half again); the staples less wanted by this times it. */
const DEAD_WAGES = 3, DEAD_WAGES_MOST = 1.5, DEAD_FOOD = 1;
/** How prices answer a thinned coin: (fineness)^-K. */
const DEBASED_K = 0.8;
/** Coin a seller has to pay out in a day where coin is scarce, beyond a tenth of a copper a head of the place. */
const BARTER_COIN = 30;
/** Days caught up at once for which the traders are reckoned (the rest only go back toward their targets). */
const CATCH_UP_CARRY = 10;
/** What a caravan asks over the price where its goods came from. */
export const CARAVAN_OVER = 1.1;
/** The share of the worth a market gives for a thing of a good it does not deal in. */
export const NOT_DEALT = 0.6;

export interface MarketsData {
  day: number;
  /** By market id: the stock of each good moved off its target, as a share of it, by the good's place in actors/data/goods.ts (an older save: all of them in order). */
  moved: Record<string, Record<number, number> | number[]>;
  /** Barter at the stalls today (E5): by "place|day", the coin a seller has paid out and what they owe in trade. */
  barters?: Record<string, { paid: number; credit: number }>;
  /** Markets that are not the seed's, and where their goods go. */
  own?: { m: MarketNode; to: [string, number][] }[];
  /** What the wanderer knows of prices elsewhere (E2): by market id, the day, and each good's price then in silver (0: not dealt in). */
  known?: Record<string, { day: number; f: number[]; heard?: boolean }>;
}

/** A price known elsewhere: seen there, or heard of. */
export interface KnownPrice {
  day: number;
  f: number[];
  heard?: boolean;
}

/** The most markets whose prices the wanderer keeps in mind; how far (km) talk of prices reaches. */
const KNOWN_MOST = 80, NEWS_KM = 250;
/** How much dearer or cheaper elsewhere a good must be to be talked of, or shown as worth carrying. */
const WORTH = 1.35;

/** How a price stands against the usual, in words. */
export function priceWord(f: number): string {
  return f < 0.6 ? 'very cheap' : f < 0.85 ? 'cheap' : f <= 1.18 ? 'at the usual price' : f <= 1.7 ? 'costly' : 'very costly';
}

/**
 * What the markets ask of the game (docs/architecture.md, The session: a part asks for the few things
 * it uses): the worker's markets, the clock and where the wanderer is, the realms' wars, harvests and
 * coin, the sickness in the towns, and the world's seed. The session gives itself; a test may give
 * less.
 */
export interface MarketsCtx {
  /** Years are going by (game/story/heirs.ts). */
  passing?: boolean;
  world: Pick<SessionWorld, 'markets' | 'trade'>;
  game: Pick<Game, 'time' | 'hud'>;
  travel: Pick<Travel, 'party'>;
  realms: Pick<Realms, 'info' | 'harvest' | 'murrainIn' | 'atWar' | 'enemies' | 'fineOf' | 'worthOf' | 'kind'>;
  epidemics: Pick<Epidemics, 'sickTowns'>;
  o: { settings: { seed: string } };
  /** What lies on the world (game/story/cataclysm.ts); none in tests that leave it out. */
  cataclysm?: { marketHit(m: MarketNode): { food: number; wood: number; cond: number; why: string } | null };
  /** A great foe at work about (game/story/menaces.ts): what it does to a market, and whose roads are beset; none in tests that leave it out. */
  /** The realms' wars on the ground (game/war/campaigns.ts): a town besieged, sacked or newly taken. */
  campaigns?: { marketHit(m: MarketNode): { food: number; arms: number; cond: number; why: string } | null; besets(m: MarketNode): boolean };
  /** The laws of its realm, where they are felt in its towns (game/war/rule.ts); none in tests that leave it out. */
  rule?: { realmHit(realm: number): { cond: number; why: string } | null };
  /** A settlement of the wanderer's that takes trade from it (game/home/village.ts); none in tests that leave it out. */
  village?: { marketHit(m: MarketNode): { cond: number; why: string } | null };
  menaces?: { marketHit(m: MarketNode): { food: number; arms: number; cond: number; why: string } | null; besets(m: MarketNode): boolean };
  /** Fire and flood about the towns (game/weather/hazards.ts; X5c); none in tests that leave it out. */
  hazards?: { marketHit(m: MarketNode): { flood: boolean; fire: boolean } };
}

export class Markets {
  nodes: MarketNode[] | null = null;
  private byId = new Map<string, MarketNode>();
  /** Each town's place in the list (its ways name their neighbours by it). */
  private index = new Map<string, number>();
  /** Stock against target, for markets that have moved. */
  readonly moved = new Map<string, Float32Array>();
  private day = -1;
  private asked = false;

  constructor(private readonly s: MarketsCtx) {}

  private loading: Promise<void> | null = null;

  /** The markets, asked of the worker once. */
  private load(): void {
    if (this.asked || !this.s.world.markets) return;
    this.asked = true;
    this.loading = this.s.world.markets().then((m) => this.setMarkets(m.map((x) => ({ ...x })))).catch(() => {});
  }

  /** When the markets are known (at once if they are, or cannot be asked). */
  async loaded(): Promise<void> {
    this.load();
    if (this.loading) await this.loading;
  }

  /** The towns and cities by where they are (for the nearest to a place). */
  private grid = new PlaceGrid<MarketNode>([]);

  /** Markets that are not the seed's (game/home/village.ts): each with the towns its goods go to, and how far (km). */
  private own = new Map<string, { m: MarketNode; to: [string, number][] }>();
  /** One begun, or as it stands now. */
  keeps(m: MarketNode, to: [string, number][]): void {
    const had = this.index.get(m.id);
    this.own.set(m.id, { m, to });
    if (!this.nodes) return;
    if (had === undefined) this.joins(m, to);
    else {
      const { nb: _nb, realm, ...rest } = m, at = this.nodes[had];
      Object.assign(at, rest);
      if (at.realm !== realm) {
        at.realm = realm;
        this.pairs(this.nodes);
      }
      this.own.get(m.id)!.m = at;
    }
    this.stir();
  }
  private joins(m: MarketNode, to: [string, number][]): void {
    const nodes = this.nodes!, i = nodes.push(m) - 1;
    this.index.set(m.id, i);
    this.byId.set(m.id, m);
    this.grid.add(m);
    m.nb = [];
    for (const [id, km] of to) {
      const j = this.index.get(id);
      if (j === undefined) continue;
      m.nb.push([j, km, 0, 0]);
      nodes[j].nb = [...nodes[j].nb, [i, km, 0, 0]];
    }
    this.pairs(nodes);
  }

  setMarkets(m: MarketNode[]): void {
    this.nodes = m;
    this.grid = new PlaceGrid(m);
    this.pairs(m);
    this.byId = new Map(m.map((x) => [x.id, x]));
    this.index = new Map(m.map((x, i) => [x.id, i]));
    this.taken.clear();
    this.asked = true;
    for (const x of this.own.values()) this.joins(x.m, x.to);
  }
  private pairs(m: MarketNode[]): void {
    this.realmPairs = new Set();
    for (const a of m) for (const nb of a.nb) {
      const b = m[nb[0]];
      if (b && a.realm >= 0 && b.realm >= 0 && a.realm !== b.realm) this.realmPairs.add(`${Math.min(a.realm, b.realm)}|${Math.max(a.realm, b.realm)}`);
    }
  }

  /** The markets whose towns are another realm's than the seed's (by index), for the worker's reckoning of trade. */
  private taken = new Map<number, number>();
  /** A town another realm's from now (game/war/campaigns.ts): its prices, coin and tolls go with it, and its villages'. */
  hold(id: string, realm: number): void {
    const m = this.byId.get(id), i = this.index.get(id);
    if (!m || i === undefined || !this.nodes) return;
    m.realm = realm;
    this.taken.set(i, realm);
    for (const [k, v] of this.byId) if (v.tier === 'village' && !v.mine) this.byId.delete(k);
    this.pairs(this.nodes);
    this.stir();
  }
  /** Where a market is in the list its neighbours' ways count in (-1: it is not a town of the world). */
  indexOf(id: string): number {
    return this.index.get(id) ?? -1;
  }

  /** A market by its settlement's id. */
  at(id: string | null | undefined): MarketNode | undefined {
    this.load();
    return id ? this.byId.get(id) : undefined;
  }

  /**
   * The market of the place the wanderer is in: a town's or a city's own; a village's (villages are
   * laid on the local map, not by the world) is a small market of its own, dealing in the staples and
   * what the country makes plenty of, at the prices of the nearest town's (`villageOf`). Out in the
   * country, the nearest town's within some 50 km (its realm, its coin and its prices), and none
   * further off: open country is no market of its own.
   */
  here(): MarketNode | undefined {
    const h = this.s.game.hud;
    const id = h.town?.id ?? h.settlement?.id;
    const m = this.at(id);
    if (m || !this.nodes) return m;
    const [lon, lat] = this.s.travel.party();
    return id ? this.villageOf(id, lon, lat, h.settlement?.name) : this.nearestTown(lon, lat);
  }

  /** A village's market, by the nearest town's (within some 50 km): made once, and kept by its id. */
  villageOf(id: string, lon: number, lat: number, name?: string): MarketNode | undefined {
    const have = this.byId.get(id);
    if (have) return have;
    const best = this.nearestTown(lon, lat);
    if (!best) return undefined;
    const f = best.f.map((x, k) => (x > 0 && (EVERYWHERE.includes(GOODS[k].id) || x <= VILLAGE_MAKES) ? x : 0));
    const v: MarketNode = { ...best, id, name: name ?? best.name, tier: 'village', pop: VILLAGE_PEOPLE, cond: Math.max(0, best.cond - 10), f, nb: [] };
    this.byId.set(id, v);
    return v;
  }

  /**
   * Whether a market has the crops (their seed and what they give) of the Old World or the New
   * (docs/design/homestead.md, H4): its own always; the other's only where trader colonies stand between
   * them: in the colonies and the towns that trade with one; and, once there are colonies, in the
   * ports and cities of the Old World.
   */
  growsHere(world: 'old' | 'new', m: MarketNode | undefined): boolean {
    if (!m) return world === 'old';
    if ((world === 'new') === !!m.nw) return true;
    if (m.nw) return !!m.colony || (this.nodes ?? []).some((c) => c.colony && c.nb.some(([i]) => this.nodes?.[i]?.id === m.id)) || m.nb.some(([i]) => this.nodes?.[i]?.colony);
    return (!!m.port || m.tier === 'city') && (this.nodes ?? []).some((c) => c.colony);
  }

  /** A good's stock there, against its target. */
  stock(m: MarketNode, k: number): number {
    return this.moved.get(m.id)?.[k] ?? 1;
  }

  /** A good's price there, as a share of the world's usual price (0: not dealt in there). */
  goodFactor(m: MarketNode, k: number): number {
    const f = m.f[k];
    if (!f) return 0;
    return f * this.mods(m).f[k] * stockFactor(this.stock(m, k));
  }

  /**
   * A good's price there in silver, as a share of the usual (0: not dealt in): its price set apart
   * from a thinned coin (E5), so that markets of different realms can be set against each other.
   */
  silverFactor(m: MarketNode, k: number): number {
    return this.goodFactor(m, k) / this.mods(m).price;
  }

  /** The market of the place the wanderer is in, or about them (for its realm). */
  near(): MarketNode | undefined {
    return this.here();
  }

  /** What the world's events do to a market now (cached a day), and to each realm's markets alike. */
  private modCache = new Map<string, Mods>();
  private realmCache = new Map<number, { f: Float32Array; cond: number; why: string[]; price: number; foes: number[] | null; whole: Mods }>();
  private sickToday = new Map<string, { i: number; d: number }>();
  private modDay = -1;

  /**
   * What the world's events do to a realm's markets, all alike (E4, E5): its harvest (the staples
   * dearer after a poor one, cheaper after a good one; the condition with it), a murrain, its wars
   * (arms, iron, horses and food dearer, luxuries less wanted, the condition down), and its coin
   * thinned. A market on a border with the enemy, or with sickness in it, is reckoned from this
   * (`mods`).
   */
  private realmMods(realm: number): { f: Float32Array; cond: number; why: string[]; price: number; foes: number[] | null; whole: Mods } {
    const had = this.realmCache.get(realm);
    if (had) return had;
    const f = new Float32Array(NG).fill(1);
    let cond = 0, foes: number[] | null = null;
    const why: string[] = [];
    const realms = this.s.realms;
    if (realm >= 0 && realms.info) {
      const h = realms.harvest(realm);
      if (h !== 1) {
        for (const id of FOOD) f[GOOD.get(id)!] *= Math.pow(h, -HARVEST_K);
        for (const id of ['olives', 'wine']) f[GOOD.get(id)!] *= Math.pow(h, -HARVEST_K / 2);
        cond += Math.max(-20, Math.min(8, (h - 1) * 40));
        if (h < 0.85) why.push(h < 0.65 ? 'a failed harvest' : 'a poor harvest');
        else if (h > 1.12) why.push('a plentiful harvest');
      }
      // A murrain on the herds (H1): meat, hides and wool dear.
      if (realms.murrainIn(realm)) {
        f[GOOD.get('cattle')!] *= MURRAIN_CATTLE;
        f[GOOD.get('wool')!] *= MURRAIN_WOOL;
        cond -= 6;
        why.push('a murrain on the cattle');
      }
      if (realms.atWar(realm)) {
        foes = realms.enemies(realm);
        for (const id of ['tools', 'iron', 'horses']) f[GOOD.get(id)!] *= WAR_ARMS;
        for (const id of FOOD) f[GOOD.get(id)!] *= WAR_FOOD;
        f[GOOD.get('cattle')!] *= WAR_FOOD;
        GOODS.forEach((g, k) => {
          if (g.kind === 'luxury' && !['silver', 'gold'].includes(g.id)) f[k] *= WAR_LUX;
        });
        cond -= 10;
        why.push('the war');
      }
    }
    const law = this.s.rule?.realmHit(realm);
    if (law) {
      cond += law.cond;
      why.push(law.why);
    }
    // A realm's coin thinned to pay for its war buys less (E5: game/economy/realms.ts).
    // And what a coin is worth abroad, prices at home answer: a strong realm's coin buys more there, a weak one's less (`worthOf`).
    const fine = realm >= 0 ? realms.fineOf(realm) : 1, worth = realm >= 0 && realms.info ? realms.worthOf(realm) : 1, price = worth !== 1 ? Math.pow(worth, -DEBASED_K) : 1;
    const fp = new Float32Array(f);
    if (price !== 1) for (let k = 0; k < NG; k++) fp[k] *= price;
    const whole: Mods = { f: fp, cond, why: fine < 1 ? [...why, 'its thinned coin'] : [...why], any: why.length > 0, price, wages: 1 };
    const out = { f, cond, why, price, foes, whole };
    this.realmCache.set(realm, out);
    return out;
  }

  /**
   * What the world's events do to a market (E4): its realm's (`realmMods`), more on a border with
   * the enemy (food dearer again, the condition down by 20 rather than 10), and sickness in the town
   * (game/sickness/epidemics.ts: hands short, so made goods dearer; luxuries less wanted; the condition down;
   * after many dead, work dearer and the staples less wanted). Each good's price is multiplied by its
   * share (1: no change). The same object for every market of a realm untouched by either.
   */
  mods(m: MarketNode): Mods {
    const day = Math.floor(this.s.game.time / 86400);
    if (day !== this.modDay) {
      this.modCache.clear();
      this.realmCache.clear();
      this.sickToday = this.s.epidemics.sickTowns();
      this.modDay = day;
    }
    const had = this.modCache.get(m.id);
    if (had) return had;
    const r = this.realmMods(m.realm);
    const border = !!r.foes && m.nb.some((n) => r.foes!.includes(this.nodes?.[n[0]]?.realm ?? -1));
    const sick = this.sickToday.get(m.id);
    const sickNow = !!sick && (sick.i > 0.002 || sick.d > 0.002);
    // Fire and flood about the town in the last season (game/weather/hazards.ts; X5c).
    const hz = this.s.hazards?.marketHit(m) ?? { flood: false, fire: false }, foe = this.s.menaces?.marketHit(m) ?? null, end = this.s.cataclysm?.marketHit(m) ?? null, war = this.s.campaigns?.marketHit(m) ?? null, outdone = this.s.village?.marketHit(m) ?? null;
    if (!border && !sickNow && !hz.flood && !hz.fire && !foe && !end && !war && !outdone) {
      this.modCache.set(m.id, r.whole);
      return r.whole;
    }
    const f = new Float32Array(r.f);
    let cond = r.cond, wages = 1;
    const why = r.why.map((x) => (x === 'the war' && border ? 'the war on the border' : x));
    for (const hit of [foe, war]) if (hit) {
      for (const id of FOOD) f[GOOD.get(id)!] *= hit.food;
      for (const id of ['tools', 'iron', 'horses']) f[GOOD.get(id)!] *= hit.arms;
      cond += hit.cond;
      why.push(hit.why);
    }
    if (outdone) {
      cond += outdone.cond;
      why.push(outdone.why);
    }
    if (end) {
      for (const id of FOOD) f[GOOD.get(id)!] *= end.food;
      f[GOOD.get('timber')!] *= end.wood;
      cond += end.cond;
      why.push(end.why);
    }
    if (hz.flood) {
      for (const id of FOOD) f[GOOD.get(id)!] *= FLOOD_FOOD;
      cond += HAZARD_COND;
      why.push('the floods');
    }
    if (hz.fire) {
      f[GOOD.get('timber')!] *= FIRE_TIMBER;
      for (const id of FOOD) f[GOOD.get(id)!] *= FIRE_FOOD;
      cond += HAZARD_COND;
      why.push('the forest fire');
    }
    if (border) {
      for (const id of FOOD) f[GOOD.get(id)!] *= WAR_FOOD;
      cond -= 10;
    }
    if (sickNow) {
      const hands = Math.min(0.5, 8 * sick.i + 2 * sick.d);
      for (const id of ['cloth', 'tools']) f[GOOD.get(id)!] *= 1 + hands;
      GOODS.forEach((g, k) => {
        if (g.kind === 'luxury' && !['silver', 'gold'].includes(g.id)) f[k] *= 1 - Math.min(0.3, 5 * sick.i);
      });
      cond -= Math.min(40, 600 * sick.i + 100 * sick.d);
      // The dead (H1): hands are short, so work costs more; fewer mouths, so the staples are less wanted.
      if (sick.d > 0.002) {
        wages = Math.min(DEAD_WAGES_MOST, 1 + DEAD_WAGES * sick.d);
        for (const id of FOOD) f[GOOD.get(id)!] *= Math.max(0.6, 1 - DEAD_FOOD * sick.d);
      }
      why.push(sick.i > 0.002 ? 'the sickness' : 'the dead of the sickness');
    }
    // (Only these move the goods between markets; a coin thinned moves every price alike, its silver the same.)
    const any = why.length > 0;
    if (r.price !== 1) {
      for (let k = 0; k < NG; k++) f[k] *= r.price;
      why.push('its thinned coin');
    }
    const out: Mods = { f, cond, why, any, price: r.price, wages };
    this.modCache.set(m.id, out);
    if (this.modCache.size > 20000) this.modCache.clear();
    return out;
  }

  /** The months' bandits on a way (E4): drawn each month, more where the towns are poor and where there is war. */
  bandits(i: number, j: number): boolean {
    const a = this.nodes?.[i], b = this.nodes?.[j];
    if (!a || !b) return false;
    if (this.s.menaces?.besets(a) || this.s.menaces?.besets(b) || this.s.campaigns?.besets(a) || this.s.campaigns?.besets(b)) return true;
    const mo = Math.floor(this.s.game.time / (30 * 86400));
    const poor = a.cond + this.mods(a).cond < BANDIT_POOR || b.cond + this.mods(b).cond < BANDIT_POOR;
    return banditsOn(this.s.o.settings.seed, i, j, mo, poor, this.s.realms.atWar(a.realm) || this.s.realms.atWar(b.realm));
  }

  /**
   * What carrying a good along a way costs now, as a share of its usual price (null: shut): the
   * carrying, the toll by the realms' relation now (shut at war: game/economy/realms.ts), and the risk where
   * bandits are on it.
   */
  cost(k: number, a: MarketNode, nb: MarketNode['nb'][number]): number | null {
    const b = this.nodes?.[nb[0]];
    const realms = this.s.realms;
    let toll = nb[3];
    if (b && realms.info) toll = tollOf(realms.kind(a.realm, b.realm));
    const c = wayCost(k, [nb[0], nb[1], nb[2], toll]);
    if (c === null) return null;
    const i = this.index.get(a.id) ?? -1;
    return c + (!nb[2] && i >= 0 && this.bandits(i, nb[0]) ? BANDIT_COST : 0);
  }

  /** Something has changed that the prices should show at once, not on the morrow. */
  stir(): void {
    this.modDay = -1;
  }

  /** Bandits on the ways of the market about a place (for the robbers met on the road: game/law/justice.ts). */
  banditsNear(lon: number, lat: number): boolean {
    const m = this.nearestTown(lon, lat), i = m ? this.index.get(m.id) ?? -1 : -1;
    return !!m && i >= 0 && m.nb.some((n) => !n[2] && this.bandits(i, n[0]));
  }

  /** Talk of the roads (E4): where bandits are on the ways of the markets about. */
  banditNews(lon: number, lat: number): string[] {
    const out: string[] = [];
    if (!this.nodes) return out;
    const near = new Set(this.grid.near(lon, lat, BANDIT_NEWS_KM).map((x) => x.t));
    for (const [i, m] of this.nodes.entries()) {
      if (!near.has(m)) continue;
      for (const n of m.nb) {
        if (n[2] || n[0] < i || !this.bandits(i, n[0])) continue;
        out.push(`There are bandits on the road between ${m.name} and ${this.nodes[n[0]].name}: the carters will not go that way without guards, and goods are short at both ends.`);
        if (out.length >= 3) return out;
      }
    }
    return out;
  }

  /** The towns of the seed about a place, the nearest first. */
  townsNear(lon: number, lat: number, km: number): { m: MarketNode; km: number }[] {
    return this.nodes ? this.grid.near(lon, lat, km).filter((x) => !x.t.mine && x.t.tier !== 'village').map((x) => ({ m: x.t, km: x.km })).sort((a, b) => a.km - b.km) : [];
  }
  /** Where one's goods go that is not the seed's. */
  waysOf(id: string): [string, number][] {
    return this.own.get(id)?.to ?? [];
  }

  /** The nearest town's or city's market to a place (within some 50 km). */
  nearestTown(lon: number, lat: number): MarketNode | undefined {
    // (A market of the wanderer's own counts as one once it is a town.)
    return this.nodes ? this.grid.nearest(lon, lat, VILLAGE_REACH_KM, (t) => !t.mine || t.tier !== 'village') : undefined;
  }

  /** The staple food's price there: the cheapest of the staples dealt in. */
  foodFactor(m: MarketNode): number {
    let best = 0;
    for (const id of FOOD) {
      const f = this.goodFactor(m, GOOD.get(id)!);
      if (f && (!best || f < best)) best = f;
    }
    return best || m.food;
  }

  /** What work costs there, by its condition. */
  labour(m: MarketNode): number {
    const md = this.mods(m);
    return (0.85 + (0.3 * this.condition(m)) / 100) * md.price * md.wages;
  }

  /** A market's condition now (0 to 100): its own, with what the world's events do to it. */
  condition(m: MarketNode): number {
    return Math.max(0, Math.min(100, m.cond + this.mods(m).cond));
  }

  /** The good an item is reckoned by there (the staple food: the cheapest staple), and its index. */
  private goodOf(d: ItemDef, m: MarketNode): { k: number; share: number } | null {
    const ig = itemGood(d);
    if (!ig) return null;
    if (ig.good !== 'food') return { k: GOOD.get(ig.good)!, share: ig.share };
    let best = -1, bf = Infinity;
    for (const id of FOOD) {
      const k = GOOD.get(id)!, f = this.goodFactor(m, k);
      if (f && f < bf) {
        bf = f;
        best = k;
      }
    }
    return best >= 0 ? { k: best, share: ig.share } : null;
  }

  /**
   * An item's price there as a share of its worth, and whether the market deals in what it is made
   * of (a town that has no silk sells no silk cloak, and gives little for one).
   */
  itemFactor(d: ItemDef, m: MarketNode | undefined): { factor: number; dealt: boolean } {
    if (!m) return { factor: 1, dealt: true };
    const lab = this.labour(m);
    const g = this.goodOf(d, m);
    if (!g) return { factor: itemGood(d) ? lab * NOT_DEALT : lab, dealt: !itemGood(d) };
    const f = this.goodFactor(m, g.k);
    if (!f) return { factor: lab * NOT_DEALT, dealt: false };
    return { factor: (1 - g.share) * lab + g.share * f, dealt: true };
  }

  /** A good's target stock there (kg). */
  target(m: MarketNode, k: number): number {
    return targetOf(m, k);
  }

  /**
   * Things bought (sold: false) or sold there: their good taken from the stock or added to it, by the
   * weight of the good in them (`kgEach`: a thing's own weight where it has one, as a carcass or a
   * fish has, or a thing made small; else its kind's).
   */
  trade(d: ItemDef, qty: number, m: MarketNode | undefined, sold: boolean, kgEach = d.weight): void {
    if (!m) return;
    const g = this.goodOf(d, m);
    if (!g || !m.f[g.k]) return;
    const kg = kgEach * qty * g.share;
    this.shift(m, g.k, (sold ? kg : -kg) / this.target(m, g.k));
  }

  /** A good's stock moved by a share of its target (within a twentieth and five times). */
  shift(m: MarketNode, k: number, by: number): void {
    let v = this.moved.get(m.id);
    if (!v) {
      v = new Float32Array(NG).fill(1);
      this.moved.set(m.id, v);
    }
    shiftIn(v, k, by);
  }

  /** The goods dealt in there with their prices: the cheapest first. */
  report(m: MarketNode): { id: string; name: string; factor: number; word: string; stock: number }[] {
    const out: { id: string; name: string; factor: number; word: string; stock: number }[] = [];
    GOODS.forEach((g, k) => {
      const f = this.goodFactor(m, k);
      if (f) out.push({ id: g.id, name: g.name, factor: f, word: priceWord(f), stock: this.stock(m, k) });
    });
    return out.sort((a, b) => a.factor - b.factor);
  }

  /** A line on the market: what is cheap and what is dear (empty: nothing out of the way). */
  summary(m: MarketNode, most = 3): string {
    const r = this.report(m);
    const cheap = r.filter((x) => x.factor < 0.85).slice(0, most).map((x) => x.name);
    const dear = r.filter((x) => x.factor > 1.18).reverse().slice(0, most).map((x) => x.name);
    const parts = [cheap.length && `${listAnd(cheap)} ${cheap.length > 1 ? 'are' : 'is'} cheap here`, dear.length && `${listAnd(dear)} ${dear.length > 1 ? 'are' : 'is'} dear`].filter(Boolean);
    // What the world's events are doing to it (E4).
    const why = this.mods(m).why;
    const text = parts.length ? `${parts.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()) : '';
    return why.length ? `${text}${text ? ' ' : ''}Prices here are moved by ${listAnd(why)}.` : text;
  }

  /** Barter at the stalls today (E5): by place and day, the coin a seller has paid out, and what they owe in trade. */
  private barters = new Map<string, { paid: number; credit: number }>();

  /** A seller's dealings with the wanderer today, where coin is scarce. */
  barterAt(placeId: string): { paid: number; credit: number } {
    const k = `${placeId}|${Math.floor(this.s.game.time / 86400)}`;
    let b = this.barters.get(k);
    if (!b) {
      // (Yesterday's dealings are done with.)
      const today = `|${Math.floor(this.s.game.time / 86400)}`;
      for (const key of [...this.barters.keys()]) if (!key.endsWith(today)) this.barters.delete(key);
      b = { paid: 0, credit: 0 };
      this.barters.set(k, b);
    }
    return b;
  }

  /** What a seller has in coin to pay out in a day where coin is scarce. */
  barterCoin(m: MarketNode | undefined): number {
    return BARTER_COIN + Math.round((m && m.tier !== 'village' ? m.pop : 300) / 10);
  }

  /** What the wanderer knows of prices elsewhere (E2), by market id. */
  readonly known = new Map<string, KnownPrice>();
  /** Lines of talk about prices, and what each tells (game/town/conversation.ts calls `heard` when one is told). */
  private pending = new Map<string, { id: string; k: number; f: number }>();

  private today(): number {
    return Math.floor(this.s.game.time / 86400);
  }

  /** The wanderer sees a market's prices (at its stalls). */
  see(m: MarketNode): void {
    this.known.delete(m.id);
    this.known.set(m.id, { day: this.today(), f: GOODS.map((_, k) => Math.round(this.silverFactor(m, k) * 100) / 100) });
    while (this.known.size > KNOWN_MOST) this.known.delete(this.known.keys().next().value!);
  }

  /** Km between two places, and the compass way from the first. */
  private way(a: { lon: number; lat: number }, b: { lon: number; lat: number }): { km: number; dir: string } {
    const dx = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), dy = b.lat - a.lat;
    return { km: Math.round(kmBetween(a.lon, a.lat, b.lon, b.lat)), dir: compassWord(bearing(dx, dy)) };
  }

  /**
   * Talk of prices in the markets about (within some 250 km): a good much dearer or cheaper in a town
   * near than here. A trader knows more of it than most (`n`). Seeded by the speaker and the day.
   */
  news(here: MarketNode | undefined, lon: number, lat: number, n: number, seed: string): string[] {
    if (!this.nodes || n <= 0) return [];
    const at = { lon, lat }, out: string[] = [];
    const near = this.grid.near(lon, lat, NEWS_KM).map((x) => x.t).filter((t) => t.id !== here?.id && t.tier !== 'village').sort((a, b) => this.index.get(a.id)! - this.index.get(b.id)!);
    if (!near.length) return [];
    const rnd = mulberry32(hashString(`${seed}#prices#${this.today()}`));
    for (let tries = 0; tries < n * 4 && out.length < n; tries++) {
      const t = near[Math.floor(rnd() * near.length)];
      let best = -1, bestR = 1;
      GOODS.forEach((_, k) => {
        const there = this.silverFactor(t, k), mine = here ? this.silverFactor(here, k) : 1;
        if (!there || !mine) return;
        const r = there / mine;
        if (Math.max(r, 1 / r) > Math.max(bestR, 1 / bestR)) {
          bestR = r;
          best = k;
        }
      });
      if (best < 0 || Math.max(bestR, 1 / bestR) < WORTH) continue;
      const w = this.way(at, t), g = GOODS[best].name, dear = bestR > 1;
      const line = dear
        ? `${cap(g)} fetches a good price in ${t.name}, they say: they are short of it there. That is ${w.km} km ${w.dir}.`
        : `They say ${g} is cheap in ${t.name} just now, ${w.km} km ${w.dir}: a glut of it.`;
      if (out.includes(line)) continue;
      out.push(line);
      this.pending.set(line, { id: t.id, k: best, f: Math.round(this.silverFactor(t, best) * 100) / 100 });
      if (this.pending.size > 200) this.pending.delete(this.pending.keys().next().value!);
    }
    return out;
  }

  /** A line of talk told: what it says of a market's price is known (as heard, not seen). */
  heard(line: string): void {
    const p = this.pending.get(line);
    if (!p) return;
    const had = this.known.get(p.id);
    const f = had ? [...had.f] : new Array<number>(NG).fill(0);
    f[p.k] = p.f;
    this.known.set(p.id, { day: had && !had.heard ? had.day : this.today(), f, heard: had ? had.heard : true });
  }

  /**
   * Where the goods of this market are known to fetch much more, or cost much less (seen or heard):
   * the trader's reckoning, for the market's tab of the shop.
   */
  elsewhere(m: MarketNode): { good: string; text: string; gain: number }[] {
    const out: { good: string; text: string; gain: number }[] = [];
    const today = this.today();
    GOODS.forEach((g, k) => {
      const mine = this.silverFactor(m, k);
      if (!mine) return;
      let sell: { id: string; f: number; kp: KnownPrice } | null = null, buy: { id: string; f: number; kp: KnownPrice } | null = null;
      for (const [id, kp] of this.known) {
        if (id === m.id || !kp.f[k]) continue;
        if (kp.f[k] > mine * WORTH && (!sell || kp.f[k] > sell.f)) sell = { id, f: kp.f[k], kp };
        if (kp.f[k] < mine / WORTH && (!buy || kp.f[k] < buy.f)) buy = { id, f: kp.f[k], kp };
      }
      const name = (id: string) => this.byId.get(id)?.name ?? id;
      const when = (kp: KnownPrice) => {
        const d = today - kp.day;
        return `${kp.heard ? 'heard' : 'seen'} ${d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}`;
      };
      const away = (id: string) => {
        const t = this.byId.get(id);
        return t ? `, ${this.way(m, t).km} km ${this.way(m, t).dir}` : '';
      };
      if (sell) out.push({ good: g.name, gain: sell.f / mine, text: `${cap(g.name)} fetches ${Math.round((sell.f / mine) * 100 - 100)}% more in ${name(sell.id)}${away(sell.id)} (${when(sell.kp)}).` });
      if (buy) out.push({ good: g.name, gain: mine / buy.f, text: `${cap(g.name)} costs ${Math.round(100 - (buy.f / mine) * 100)}% less in ${name(buy.id)}${away(buy.id)} (${when(buy.kp)}).` });
    });
    return out.sort((a, b) => b.gain - a.gain);
  }

  /** A way's cost for a good, as a share of the usual price (null: shut). */
  wayCost(k: number, nb: MarketNode['nb'][number]): number | null {
    return wayCost(k, nb);
  }

  /**
   * The trade along a market's ways now (E3): each good carried in or out along each way, where the
   * difference in price meets the carrying and the tolls, with what it earns a carrier (the
   * difference, times its worth and the smaller market's size). The most first.
   */
  routes(m: MarketNode): { k: number; other: MarketNode; inward: boolean; km: number; sea: boolean; worth: number }[] {
    const out: { k: number; other: MarketNode; inward: boolean; km: number; sea: boolean; worth: number }[] = [];
    if (!this.nodes) return out;
    for (const nb of m.nb) {
      const o = this.nodes[nb[0]];
      if (!o) continue;
      for (let k = 0; k < NG; k++) {
        const pm = this.goodFactor(m, k) / this.mods(m).price, po = this.goodFactor(o, k) / this.mods(o).price, c = this.cost(k, m, nb);
        if (!pm || !po || c === null) continue;
        const gap = pm - po;
        if (Math.abs(gap) < c * 0.97 || Math.abs(gap) < 0.02) continue;
        out.push({ k, other: o, inward: gap > 0, km: nb[1], sea: nb[2] === 1, worth: Math.abs(gap) * GOODS[k].base * GOODS[k].use * Math.min(Math.max(100, m.pop), Math.max(100, o.pop)) });
      }
    }
    return out.sort((a, b) => b.worth - a.worth);
  }

  /** A market's trade, in words: what comes in from where, and what goes out to where. */
  tradeLines(m: MarketNode, most = 8): string[] {
    const r = this.routes(m), seen = new Set<string>(), out: string[] = [];
    for (const x of r) {
      const key = `${x.k}|${x.inward}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const how = x.sea ? 'by sea' : `by road, ${x.km} km`;
      out.push(x.inward ? `${cap(GOODS[x.k].name)} comes in from ${x.other.name} (${how}).` : `${cap(GOODS[x.k].name)} goes out to ${x.other.name} (${how}).`);
      if (out.length >= most) break;
    }
    return out;
  }

  /**
   * A caravan on the road about a place (E3): bound along the busiest way of the nearest market, with
   * the goods that go that way (at most three), so many units of each, and their price at the market
   * they come from (the caravan sells at a tenth over it).
   */
  caravan(lon: number, lat: number, rnd: () => number): { from: string; to: string; goods: { good: string; units: number; price: number }[] } | null {
    this.load();
    if (!this.nodes) return null;
    const best = this.grid.nearest(lon, lat, VILLAGE_REACH_KM, (t) => t.nb.length > 0);
    if (!best) return null;
    const r = this.routes(best).filter((x) => !x.sea);
    if (!r.length) return null;
    // A way drawn by its trade (the busier, the likelier), then its goods going that way.
    const total = r.reduce((t, x) => t + x.worth, 0);
    let roll = rnd() * total, pick = r[0];
    for (const x of r) if ((roll -= x.worth) <= 0) {
      pick = x;
      break;
    }
    const from = pick.inward ? pick.other : best, to = pick.inward ? best : pick.other;
    const goods = r.filter((x) => x.other === pick.other && x.inward === pick.inward).slice(0, 3).map((x) => ({
      good: GOODS[x.k].id, units: 4 + Math.floor(rnd() * 16), price: Math.round(this.goodFactor(from, x.k) * CARAVAN_OVER * 100) / 100,
    }));
    return goods.length ? { from: from.name, to: to.name, goods } : null;
  }

  /**
   * The traders between a market moved off its balance and its neighbours (E3): where a good is now
   * dearer in one than in the other by more than the carrying and the tolls, some of it is carried
   * across in a day, so a glut or a want spreads to the country about and eases sooner.
   */
  private carry(): void {
    if (!this.nodes) return;
    const nodes = this.nodes;
    // The markets moved, and those the world's events move (a failed harvest, a war, a sickness).
    const busy = new Set<number>();
    for (const id of this.moved.keys()) {
      const i = this.index.get(id);
      if (i !== undefined) busy.add(i);
    }
    nodes.forEach((m, i) => {
      if (this.mods(m).any) busy.add(i);
    });
    const ctx: CarryCtx = {
      nodes, busy,
      stock: (i) => this.moved.get(nodes[i].id),
      shift: (i, k, by) => this.shift(nodes[i], k, by),
      mods: (i) => this.mods(nodes[i]),
      way: (i, nb) => this.wayToday(nodes[i], nb),
    };
    carryDay(ctx);
  }

  /** A way's costs today beside the carrying (as `cost` reckons them): the toll and the bandits' risk, as a share of the price (null: shut). */
  private wayToday(a: MarketNode, nb: MarketNode['nb'][number]): number | null {
    const b = this.nodes?.[nb[0]];
    const toll = b && this.s.realms.info ? tollOf(this.s.realms.kind(a.realm, b.realm)) : nb[3];
    if (toll < 0) return null;
    const i = this.index.get(a.id) ?? -1;
    return toll / 100 + (!nb[2] && i >= 0 && this.bandits(i, nb[0]) ? BANDIT_COST : 0);
  }

  /** A day in the markets: stocks drained or glutted go back toward their targets. */
  private dayPasses(trade = true): void {
    if (trade) this.carry();
    for (const [id, v] of [...this.moved]) {
      let off = 0;
      for (let k = 0; k < NG; k++) {
        v[k] += (1 - v[k]) * RELAX;
        off = Math.max(off, Math.abs(v[k] - 1));
      }
      if (off < 0.01) this.moved.delete(id);
    }
  }

  /**
   * Called each turn: the days that have passed, at most two months caught up at once. The stocks go
   * back toward their targets here; the days' trade between the markets is reckoned in the worker
   * where there is one (`sendTrade`: off the main thread, its moves added when they come back), and
   * here, day by day, where there is none.
   */
  run(): void {
    this.load();
    const day = Math.floor(this.s.game.time / 86400);
    if (day === this.day) return;
    const from = this.day < 0 ? day : Math.max(this.day, day - 60);
    const inWorker = !!this.s.world.trade && !!this.nodes;
    // (Many days caught up at once, the traders are reckoned only for the last ten of them.)
    // (Nor in years that go by: the prices of the last days of them are what will be met with. game/story/heirs.ts)
    for (let d = from + 1; d <= day; d++) this.dayPasses(!inWorker && !this.s.passing && day - d < CATCH_UP_CARRY);
    this.day = day;
    if (inWorker && !this.s.passing) {
      this.tradeOwed = Math.min(CATCH_UP_CARRY, this.tradeOwed + (day - from));
      this.sendTrade();
    }
  }

  /** Days of trade not yet reckoned in the worker, and whether a reckoning is on its way back. */
  private tradeOwed = 0;
  private tradeAsked = false;

  /** Sends the days of trade owed to the worker, and adds what it moved when it answers (one at a time). */
  private sendTrade(): void {
    const ask = this.s.world.trade;
    if (this.tradeAsked || this.tradeOwed <= 0 || !this.nodes || !ask) return;
    const snap = this.tradeSnapshot(this.tradeOwed);
    this.tradeOwed = 0;
    this.tradeAsked = true;
    void ask(snap).then((deltas) => {
      for (const [i, dv] of deltas) {
        const m = this.nodes?.[i];
        if (!m) continue;
        for (let k = 0; k < NG; k++) if (dv[k]) this.shift(m, k, dv[k]);
      }
    }).catch(() => {}).finally(() => {
      this.tradeAsked = false;
      this.sendTrade();
    });
  }

  /**
   * What the worker needs to reckon days of trade (worker/trade.ts, `TradeSnapshot`): the stocks
   * moved, what the world's events do to each realm's markets and to those set apart, each market's
   * condition, the realms at war, and the relations of the realms on the ways.
   */
  tradeSnapshot(days: number): TradeSnapshot {
    const nodes = this.nodes ?? [], realms = this.s.realms;
    const moved: [number, Float32Array][] = [];
    for (const [id, v] of this.moved) {
      const i = this.index.get(id);
      if (i !== undefined) moved.push([i, new Float32Array(v)]);
    }
    const cond = new Float32Array(nodes.length), realmMods = new Map<number, [number, Float32Array, number, boolean]>(), marketMods: [number, Float32Array, number, boolean][] = [];
    nodes.forEach((m, i) => {
      const md = this.mods(m), r = this.realmMods(m.realm);
      cond[i] = m.cond + md.cond;
      if (md === r.whole) {
        if (!realmMods.has(m.realm)) realmMods.set(m.realm, [m.realm, md.f, md.price, md.any]);
      } else marketMods.push([i, md.f, md.price, md.any]);
    });
    const beset = nodes.flatMap((m, i) => (this.s.menaces?.besets(m) || this.s.campaigns?.besets(m) ? [i] : []));
    const atWar = realms.info ? realms.info.realms.filter((r) => realms.atWar(r.id)).map((r) => r.id) : [];
    const kinds: [number, number, string][] = [];
    if (realms.info) {
      for (const key of this.realmPairs) {
        const [a, b] = key.split('|').map(Number);
        kinds.push([a, b, realms.kind(a, b)]);
      }
    }
    return { seed: this.s.o.settings.seed, month: Math.floor(this.s.game.time / (30 * 86400)), days, moved, realmMods: [...realmMods.values()], marketMods, cond, beset, atWar, kinds, taken: [...this.taken], ...(this.own.size ? { added: nodes.slice(nodes.length - this.own.size) } : {}), seedTolls: !realms.info };
  }

  /** The pairs of realms (a < b) that a way joins: those whose relation sets a toll. */
  private realmPairs = new Set<string>();

  export(): MarketsData {
    // Only the goods moved, to keep the save small.
    const sparse = (v: Float32Array) => {
      const o: Record<number, number> = {};
      v.forEach((x, k) => {
        if (Math.abs(x - 1) >= 0.005) o[k] = Math.round(x * 1000) / 1000;
      });
      return o;
    };
    const today = `|${Math.floor(this.s.game.time / 86400)}`;
    const barters = [...this.barters].filter(([k, b]) => k.endsWith(today) && (b.paid || b.credit));
    return { day: this.day, ...(this.own.size ? { own: [...this.own.values()].map((x) => ({ m: { ...x.m, nb: [] }, to: x.to })) } : {}), moved: Object.fromEntries([...this.moved].map(([id, v]) => [id, sparse(v)])), known: Object.fromEntries(this.known), ...(barters.length ? { barters: Object.fromEntries(barters.map(([k, b]) => [k, { ...b }])) } : {}) };
  }

  import(d: MarketsData | undefined): void {
    this.moved.clear();
    this.known.clear();
    this.barters.clear();
    if (!d) return;
    for (const [k, b] of Object.entries(d.barters ?? {})) this.barters.set(k, { paid: b.paid, credit: b.credit });
    for (const [id, v] of Object.entries(d.known ?? {})) this.known.set(id, v);
    for (const [id, v] of Object.entries(d.moved ?? {})) {
      const a = new Float32Array(NG).fill(1);
      if (Array.isArray(v)) v.slice(0, NG).forEach((x, k) => (a[k] = x));
      else for (const [k, x] of Object.entries(v)) if (Number(k) < NG) a[Number(k)] = x;
      this.moved.set(id, a);
    }
    this.day = d.day ?? -1;
    for (const x of d.own ?? []) this.keeps(x.m, x.to);
  }
}
