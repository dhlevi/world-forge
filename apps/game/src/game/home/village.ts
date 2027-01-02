/**
 * The settlement about a homestead (docs/design/settlements.md; rules/village.ts, its numbers), from its first neighbours on.
 *
 * - **It grows** as far as the land can feed people and give them work, and no further; the better it is liked, and the easier it is to come to, the
 *   sooner. What is built adds work, or food. Too many for the land, or too hardly used, and some go.
 * - **They build** their own houses (game/home/neighbours.ts), and, out of the box they all pay into, what they find they need. The wanderer may have a
 *   thing built sooner, and may say where; it belongs to the place all the same. A wall is voted on. A temple is asked for by a priest.
 * - **Whoever leads it** sets the dues, says who may come, and answers for it. At first that is the wanderer. They may give it up, and live there
 *   like anybody; or stay away so long that somebody else is chosen.
 * - **Streets:** the main one where the wanderer says, or by the market; trade on it, and houses on the others.
 * - **Its market** is one of the world's (game/economy/markets.ts): what is made here goes to the towns about, and is cheaper there for it, and those that lived
 *   by making the same are the poorer.
 * - **The realm** takes notice of a village: it is sworn to, paid, or refused.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import type { Roof } from '@worldforge/core/local/roofs';
import { G, GROUND_TILES, objectId } from '@worldforge/core/local/tiles';
import { check, DC } from '../../actors/checks';
import { Identity, moneyText, Skills } from '../../actors/components';
import { FOOD, GOOD, GOODS } from '../../actors/data/goods';
import { Inventory } from '../../actors/items/inventory';
import { NEIGHBOURS_MOST, openness } from '../../rules/home-world';
import { HOME_R } from '../../rules/homestead';
import { valuesOf } from '../../rules/values';
import * as V from '../../rules/village';
import { cap, chebXY, DAY, listAnd } from '../../util';
import type { MarketNode, PlacedPerson, PlanStop, Spot } from '../../worker/protocol';
import { someone } from '../quests/deeds';
import type { PlaySession } from '../session';
import { comeUpon } from '../war/comers';
import type { Act, Section } from '../war/warband';
import type { HomeState } from './home-world';
import type { Homestead } from './homestead';
import { VillagePlans, type Lie } from './village-plan';

/** What is cleared out of the way of a street. */
const CLEARED = /^(none|tree_|tall_grass|flowers|stones|stump|bush|scrub|ferns|fire_out|twigs|pebbles|mushrooms|boulder|dead_bush|road)/;

interface Raised {
  /** Where it is wanted, and then where it stands (its corner). */
  x: number;
  y: number;
  done: number;
  up?: boolean;
  /** It is on the ground; and where the wanderer said, and not by the street; burnt. */
  set?: boolean;
  there?: boolean;
  burnt?: boolean;
  /** Who keeps it. */
  who?: string;
}
export interface Matter {
  kind: 'wall' | 'temple' | 'claim' | 'rival';
  /** The town that has sent about it. */
  town?: { id: string; name: string };
  /** When it is settled, one way or the other. */
  by: number;
  /** What the wanderer's word has done to it. */
  lean?: number;
  spoke?: boolean;
}
export interface VillageState {
  works: Partial<Record<V.WorkId, Raised>>;
  likes: number;
  dues: V.Dues;
  /** Who may come: whoever is let in, anybody, or nobody. */
  doors: 'ask' | 'open' | 'shut';
  /** Those who have come, and have not yet found their ground. */
  waiting: number[];
  /** Somebody else leads it, and since when. */
  led?: { name: string; t: number };
  asked?: number;
  matters: Matter[];
  seen: number;
  raids: number;
  box: number;
  month: number;
  wall?: { done: number; up?: number; refused?: number };
  walled?: number;
  priest?: PlacedPerson;
  /** How it stands with the realm: and when the next is due, or its men come. */
  realm?: { how: 'sworn' | 'free' | 'refused' | 'own'; due?: number; men?: number; beaten?: number; here?: boolean };
  village?: boolean;
  town?: boolean;
  /** What it is called, once it has been agreed. */
  name?: string;
  streets?: V.Street[];
  /** Its market: the realm that had it when last looked at, and when it was last sacked. */
  market?: { realm: number; sacked?: number };
  /** What has been agreed with the town it outdoes, or not. */
  trade?: { how: 'pact' | 'push'; until: number };
  talked?: number;
  /** The land about, as it was last seen (game/home/village-plan.ts). */
  lie?: Lie;
}

export class Village {
  /** The plan of it, for the view that other towns have. */
  readonly plans: VillagePlans;
  constructor(private readonly s: PlaySession) {
    this.plans = new VillagePlans(s);
  }

  private get g() {
    return this.s.game;
  }
  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private rnd(h: Homestead, what: string, day: number): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#village#${h.id}#${what}#${day}`));
  }
  of(h: Homestead): VillageState {
    const st = this.s.homeWorld.state(h);
    return (st.village ??= { works: {}, likes: V.LIKES.rests, dues: 'fair', doors: 'ask', waiting: [], matters: [], seen: this.now, raids: 0, box: 0, month: Math.floor(this.now / DAY) });
  }
  private gives(h: Homestead): V.Gives {
    return this.s.homeWorld.state(h).land?.gives ?? V.PLAIN;
  }
  private n(h: Homestead): number {
    return this.s.neighbours.of(h.id).length;
  }
  name(h: Homestead): string {
    return this.s.neighbours.hamlet(h.id) ?? h.name;
  }
  /** Whether the wanderer leads it. */
  leads(h: Homestead): boolean {
    return !this.of(h).led;
  }
  up(h: Homestead): V.WorkId[] {
    return (Object.entries(this.of(h).works) as [V.WorkId, Raised][]).filter(([, w]) => w.up && !w.burnt).map(([id]) => id);
  }

  /** What it has been agreed to call it (game/home/neighbours.ts, `hamlet`). */
  called(home: string): string | undefined {
    const h = this.s.homesteads.list.find((x) => x.id === home);
    return h && this.s.homeWorld.state(h).village?.name;
  }

  // ---- Streets --------------------------------------------------------------------------------------------------------

  /** The tiles of a street: three wide, from end to end, as far as the place goes. */
  private *tilesOf(q: V.Street): Generator<[number, number]> {
    for (let k = -V.STREETS.half; k <= V.STREETS.half; k++) for (let w = -1; w <= 1; w++) yield q.dir === 'ew' ? [q.x + k, q.y + w] : [q.x + w, q.y + k];
  }
  whyNoStreet(h: Homestead, x: number, y: number): string | null {
    const all = this.of(h).streets ?? [], far = chebXY(x, y, h.x, h.y);
    return all.length >= V.STREETS.most ? 'There are streets enough.' : far <= HOME_R + 2 ? 'Not across your own homestead. Stand where it should run.' : far > V.reach(V.MOST) - 10 ? 'That is too far out.' : this.g.z !== null ? 'Not from in here.' : null;
  }
  private street(h: Homestead, x: number, y: number, dir: V.Street['dir']): void {
    const v = this.of(h), all = (v.streets ??= []);
    all.push({ x, y, dir, ...(all.length ? {} : { main: true }) });
  }
  /** Laid on the ground: earth trodden by carts, and later cobbled. What is built, planted or wet is gone round. */
  private lays(h: Homestead, q: V.Street, as: 'road' | 'cobbles'): boolean {
    const g = this.g, s = this.s;
    for (const [x, y] of this.tilesOf(q)) if (!g.map.loaded(x, y)) return false;
    for (const [x, y] of this.tilesOf(q)) {
      const gr = GROUND_TILES[g.map.groundAt(x, y, null)];
      if (chebXY(x, y, h.x, h.y) <= HOME_R || !gr?.pass || gr.water || /^(floor_|field|garden|planks|bridge)/.test(gr.name) || g.map.roofsIn(x, y, x, y).length || s.farms.plotAt(x, y)) continue;
      const on = g.map.objectName(x, y, null);
      if (!CLEARED.test(on)) continue;
      if (on !== 'none') g.map.setObjectAt(x, y, null, 0);
      g.map.setGroundKept(x, y, G(as));
    }
    return true;
  }
  /** Whether a tile is hard by a street: kept for those who will live on it. */
  byStreet(h: Homestead, x: number, y: number): boolean {
    return (this.of(h).streets ?? []).some((q) => (q.dir === 'ew' ? Math.abs(y - q.y) < 30 && Math.abs(x - q.x) < V.STREETS.half + 14 : Math.abs(x - q.x) < 28 && Math.abs(y - q.y) < V.STREETS.half + 12));
  }
  /** Ground on a street for a house: those who live by the land (the more of them, the more land there is) go out to it instead. */
  lot(h: Homestead, seed: number): { x: number; y: number; face: 1 | -1 } | null {
    const st = this.s.homeWorld.state(h).village?.streets?.filter((q) => q.laid) ?? [], g = this.gives(h), all = this.s.neighbours.of(h.id), farms = all.filter((n) => n.site.kind !== 'cottage').length;
    if (!st.length || (farms < 3 + g.field * 12 && seed % 100 < 40)) return null;
    const [hw, hd] = V.LOT.half, out: { x: number; y: number; face: 1 | -1; d: number }[] = [];
    for (const q of st) for (let k = -V.STREETS.half + hw + 1; k <= V.STREETS.half - hw; k += q.dir === 'ew' ? V.LOT.step : 2 * hd + 2) for (const side of [-1, 1] as const) {
      // (The main street's middle is kept for trade.)
      if (q.main && Math.abs(k) < V.TRADE_END) continue;
      const [x, y] = q.dir === 'ew' ? [q.x + k, q.y + side * (hd + 2)] : [q.x + side * (hw + 2), q.y + k];
      out.push({ x, y, face: q.dir === 'ew' ? (side === -1 ? 1 : -1) : 1, d: Math.abs(k) + (q.main ? 8 : 0) });
    }
    for (const c of out.sort((a, b) => a.d - b.d)) if (this.s.neighbours.open(c.x - hw, c.y - hd, c.x + hw, c.y + hd)) return c;
    return null;
  }
  /** Where a thing of the place's own would front on the main street, the nearest the middle first. */
  private front(h: Homestead, w: V.WorkDef): [number, number] | null {
    const q = this.of(h).streets?.find((x) => x.main && x.laid), [W, H] = w.size;
    if (!q) return null;
    const at: [number, number, number][] = [];
    for (let k = -V.STREETS.half; k <= V.STREETS.half - W; k++) for (const side of [-1, 1]) {
      // (Doors are to the south: on a street that runs east and west, trade is on its north side.)
      if (q.dir === 'ew') {
        if (side === -1) at.push([q.x + k, q.y - 1 - H, Math.abs(k + W / 2)]);
      } else at.push([side < 0 ? q.x - 1 - W : q.x + 2, q.y + k, Math.abs(k + H / 2)]);
    }
    for (const [x, y] of at.sort((a, b) => a[2] - b[2])) if (chebXY(x + (W >> 1), y + (H >> 1), h.x, h.y) > HOME_R + 7 && this.s.neighbours.open(x - (q.dir === 'ew' ? 1 : 0), y - 1, x + W - (q.dir === 'ew' ? 0 : 1), y + H - 1)) return [x, y];
    return null;
  }

  // ---- Trade ----------------------------------------------------------------------------------------------------------------

  marketId(h: Homestead): string {
    return `own:${h.id}`;
  }
  /** Its market among the world's, if it has one. */
  private market(h: Homestead): MarketNode | undefined {
    const M = this.s.markets, id = this.marketId(h);
    return M.indexOf(id) >= 0 ? M.at(id) : undefined;
  }
  /** What it makes, by the goods of the world (actors/data/goods.ts). */
  private made(h: Homestead, v: VillageState, near: MarketNode): [number, number][] {
    const food = FOOD.map((id) => GOOD.get(id)!).filter((k) => near.f[k]).sort((a, b) => near.f[a] - near.f[b])[0], how = v.trade && this.now < v.trade.until ? (v.trade.how === 'pact' ? V.OUTDOES.half : V.OUTDOES.push) : 1;
    return Object.entries(V.makes(this.gives(h), this.up(h), this.n(h))).flatMap(([id, x]): [number, number][] => {
      const k = id === 'food' ? food : GOOD.get(id);
      return k === undefined ? [] : [[k, x * how]];
    });
  }
  /** Its market, once it has a house for one, as it stands today; and what has been made put upon it. */
  private sells(h: Homestead, st: HomeState, v: VillageState, n: number): void {
    const M = this.s.markets;
    // (Its market house burnt, it is a place on the roads still, with nothing to sell.)
    const open = this.up(h).includes('market');
    if (!M.nodes || (!open && M.indexOf(this.marketId(h)) < 0)) return;
    const id = this.marketId(h), had = M.indexOf(id) >= 0 ? M.at(id) : undefined, was = had?.tier, [lon, lat] = this.s.homesteads.lonLat(h), towns = had ? [] : M.townsNear(lon, lat, V.WAYS.km).slice(0, V.WAYS.most), near = had ? M.nodes[had.nb[0]?.[0]] : towns[0]?.m;
    if (!near) return;
    const made = open ? this.made(h, v, near) : [], f = near.f.map((x, k) => (made.some(([g]) => g === k) ? Math.round(((near.f[k] || 1) * (1 - V.CHEAPER * (made.find(([g]) => g === k)![1]))) * 1000) / 1000 : GOODS[k].kind === 'luxury' && !v.town ? 0 : x));
    const free = v.realm?.how === 'own' || v.realm?.how === 'refused', realm = had ? (free ? -1 : v.market && had.realm >= 0 ? had.realm : near.realm) : free ? -1 : near.realm;
    M.keeps({ ...near, id, name: this.name(h), tier: v.town ? 'town' : 'village', pop: n * V.SERVES, lon, lat, realm, cond: Math.round(Math.max(10, Math.min(90, v.likes))), f, food: near.food, nb: [], port: undefined, crime: undefined, colony: undefined, mine: true }, had ? M.waysOf(id) : towns.map((x) => [x.m.id, Math.max(1, Math.round(x.km * V.WAYS.road))]));
    const m = M.at(id)!;
    if (!had) {
      v.market = { realm: m.realm };
      this.tell(st, `There is a market at ${this.name(h)} now, and carts go between it and ${listAnd(towns.map((x) => x.m.name))}.`);
    }
    if (v.town && was !== 'town') this.s.campaigns.counts();
    for (const [k, x] of made) M.shift(m, k, x * V.OUTPUT);
  }
  /** How much it takes from a town that lives by the same things (0 on). */
  outdoes(h: Homestead, m: MarketNode): number {
    const v = this.s.homeWorld.state(h).village, own = this.market(h), nodes = this.s.markets.nodes;
    if (!this.up(h).includes('market') || !v || !own || !nodes || !own.nb.some(([i]) => nodes[i]?.id === m.id)) return 0;
    return Math.min(V.OUTDOES.most, this.made(h, v, m).reduce((t, [k, x]) => t + (m.f[k] && m.f[k] < 1 ? x * V.OUTDOES.each : 0), 0) * Math.min(1, this.n(h) / 22) * Math.min(1.6, Math.sqrt(4000 / Math.max(500, m.pop))));
  }
  /** What that does to it (game/economy/markets.ts). */
  marketHit(m: MarketNode): { cond: number; why: string } | null {
    if (m.mine) return null;
    for (const h of this.s.homesteads.list) {
      const x = this.outdoes(h, m);
      if (x >= 2) return { cond: -Math.round(x), why: `what ${this.name(h)} sells for less` };
    }
    return null;
  }
  /** What a month's trade brings in, by what its goods fetch: a glut of them fetches little. */
  private brings(h: Homestead, v: VillageState): number {
    const M = this.s.markets, m = this.market(h);
    return m ? this.made(h, v, m).reduce((t, [k, x]) => t + x * V.BRINGS * M.goodFactor(m, k), 0) : 0;
  }
  /** The wars come to it, as to any town (game/war/campaigns.ts). */
  private wars(h: Homestead, st: HomeState, v: VillageState, r: () => number): void {
    const m = this.market(h), x = v.market;
    if (!m || !x) return;
    const sacked = this.s.campaigns.d.sacked[m.id];
    if (sacked !== undefined && sacked !== x.sacked) {
      x.sacked = sacked;
      const gone = this.up(h).filter((id) => id !== 'temple' && r() < 0.4).slice(0, 4), left: string[] = [];
      for (const id of gone) v.works[id]!.burnt = true;
      for (let i = 0; i < Math.ceil(this.n(h) * 0.3); i++) {
        const who = this.s.neighbours.leaves(h.id);
        if (who) left.push(who);
      }
      v.box = 0;
      v.likes = Math.max(5, v.likes - 30);
      this.tell(st, `${this.name(h)} has been sacked. ${gone.length ? `They burnt ${listAnd(gone.map((id) => `the ${V.WORKS[id].name}`))}. ` : ''}${left.length} household${left.length === 1 ? ' has' : 's have'} gone, and the box with them.`);
    }
    if (m.realm !== x.realm) {
      x.realm = m.realm;
      if (m.realm >= 0) {
        v.realm = { how: 'sworn' };
        v.likes = Math.max(0, v.likes - 8);
        this.tell(st, `${this.name(h)} belongs to ${this.s.campaigns.name(m.realm)} now. There is a new flag. It is the old flag, turned over, until somebody can find the cloth.`);
      }
    }
  }

  // ---- How many -----------------------------------------------------------------------------------------------------

  /** How many households the land can keep, as things are. */
  keeps(h: Homestead): number {
    const g = this.gives(h), up = this.up(h);
    return Math.max(NEIGHBOURS_MOST, Math.min(V.MOST, V.fed(g, up), V.worked(g, up)));
  }
  room(h: Homestead): number {
    return this.s.hamlet.has(h.id, 'well') ? this.keeps(h) : Math.min(V.DRY, this.keeps(h));
  }
  /** What holds it back, in words. */
  private held(h: Homestead): string {
    const g = this.gives(h), up = this.up(h), f = V.fed(g, up), w = V.worked(g, up), n = this.n(h);
    if (n < this.room(h)) return 'There is room for more.';
    return !this.s.hamlet.has(h.id, 'well') && n >= V.DRY ? 'It can grow no further without a well.' : n >= V.MOST ? 'It is as big as it can be, and still be one place.' : f <= w ? 'The land will feed no more than this.' : 'There is not work here for any more.';
  }

  // ---- As the days go ---------------------------------------------------------------------------------------------------

  passDay(h: Homestead, st: HomeState, day: number): void {
    const n = this.n(h), v = this.of(h), r = this.rnd(h, 'day', day), t = day * DAY, land = st.land!;
    if (!n && !v.waiting.length) return;
    const gone = (t - v.seen) / DAY, up = this.up(h), room = this.room(h);
    // How it is liked.
    const rests = V.LIKES.rests + V.DUES[v.dues].likes + Math.min(24, up.reduce((a, id) => a + V.WORKS[id].likes, 0)) + (n > room ? V.LIKES.crowded : 0) + v.raids * V.LIKES.raid + (v.walled ? 4 : 0);
    v.likes = Math.max(0, Math.min(100, v.likes + (rests - v.likes) * V.LIKES.moves));
    if (day % 30 === 0) v.raids = Math.max(0, v.raids - 1);
    // Left to themselves, they choose somebody.
    if (!v.led && n >= 5 && gone > V.FORGOTTEN) {
      this.chooses(h, v, t);
      this.tell(st, `You were away so long that they have chosen somebody to speak for the place: ${v.led!.name}. Nobody meant anything by it. There was a matter of a pig.`);
    }
    // Who comes, and who goes.
    const open = v.led || v.doors === 'open' || (v.doors === 'ask' && gone > 30);
    if (n + v.waiting.length < room && v.doors !== 'shut' && n >= 1) {
      const p = V.COMES * (0.25 + 0.75 * openness(land)) * (v.likes / 60) * Math.min(1, 0.4 + n / 10);
      if (r() < p) {
        if (open) v.waiting.push(hashString(`${h.id}#comes#${day}`));
        else st.coming = true;
      }
    }
    if (n > 2 && (v.likes < V.GOES_UNDER || n > room + 1) && r() < V.GOES) {
      const who = this.s.neighbours.leaves(h.id);
      if (who) this.tell(st, `${who} and household have gone. ${v.likes < V.GOES_UNDER ? 'They did not say why, and said it to everybody.' : 'There was not enough here for them, and they went while they still had the cart.'} The house stands empty.`);
    }
    if (day - v.month >= 30) this.month(h, v, day, n);
    this.builds(h, st, v, day, n);
    this.minds(h, st, v, day, n, r);
    this.sells(h, st, v, n);
    this.wars(h, st, v, r);
  }
  /** Once a month: the dues, and what the works of the place bring in. */
  private month(h: Homestead, v: VillageState, day: number, n: number): void {
    v.month = day;
    const all = n * V.DUES[v.dues].each * (this.s.hamlet.has(h.id, 'mill') ? 1.25 : 1) + this.up(h).reduce((t, id) => t + (V.WORKS[id].pays ?? 0), 0) + this.brings(h, v);
    v.box = Math.min(V.BOX, v.box + all * (v.realm?.how === 'sworn' ? 1 - V.CLAIM.share : 1));
  }
  private tell(st: HomeState, text: string): void {
    (st.news ??= []).push(text);
    st.news = st.news.slice(-8);
  }
  /** Out of the box, what they find they need: one thing at a time. */
  private builds(h: Homestead, st: HomeState, v: VillageState, day: number, n: number): void {
    const now = day * DAY;
    // (A thing done with nobody by counts as standing; it is set up on the ground when there is somebody: `tick`.)
    for (const w of Object.values(v.works)) if (!w.up && now >= w.done && !this.shown(h)) w.up = true;
    if (v.wall && !v.walled && now >= v.wall.done) v.walled = now;
    if (day % 5 || Object.values(v.works).some((w) => !w.up) || (v.wall && !v.walled && !v.wall.refused)) return;
    if (!this.s.neighbours.hamlet(h.id)) return;
    // A street of their own, if nobody has said where one should be; and stones on them, in a town that can pay for it.
    if (n >= V.STREETS.own && !v.streets?.length) {
      const q = v.works.market ?? Object.values(v.works).find((w) => w.set);
      if (q?.set) this.street(h, q.x + 4, q.y + 9, 'ew');
      else this.street(h, h.x, h.y + HOME_R + 12, 'ew');
      this.tell(st, 'They have paced out a street. It goes from nowhere to nowhere, and they are very pleased with it.');
      return;
    }
    const bare = v.town && v.streets?.find((q) => q.laid && !q.paved);
    if (bare && v.box >= V.STREETS.pave + 100) {
      v.box -= V.STREETS.pave;
      bare.paved = true;
      bare.laid = false;
      this.tell(st, 'They are putting stones down in the street. It is a town, they say, and a town has stones.');
      return;
    }
    // Water, before anything.
    if (n >= 5 && !this.s.hamlet.has(h.id, 'well')) {
      const cost = this.s.hamlet.begins(h, 'well', v.box);
      if (cost) {
        v.box -= cost;
        this.tell(st, 'They are digging a well. They have asked one another about it for some time, and then somebody fetched a spade.');
      }
      return;
    }
    const next = Object.values(V.WORKS).filter((w) => w.id !== 'temple' && !v.works[w.id] && n >= w.from && !V.lacks(w, this.gives(h))).sort((a, b) => this.wants(h, b) - this.wants(h, a))[0];
    if (!next || v.box < next.cost) return;
    v.box -= next.cost;
    v.works[next.id] = { x: h.x, y: h.y, done: now + next.days * DAY };
    this.tell(st, `They are building ${this.a(next.name)}, out of the box. ${v.led ? `${v.led.name} says that it was talked of for years, and it was.` : 'You were going to be asked, and then it seemed a pity to trouble you.'}`);
  }
  /** How much a thing is wanted: by what holds the place back. */
  private wants(h: Homestead, w: V.WorkDef): number {
    const g = this.gives(h), up = this.up(h), hungry = V.fed(g, up) <= V.worked(g, up);
    return w.likes + (hungry ? 4 * (w.feeds ?? 0) : 4 * (w.jobs ?? 0)) - w.cost / 60;
  }
  private a(name: string): string {
    return /^(fishers|stonecutters|healer)/.test(name) ? `a ${name}` : `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
  }
  /** Votes, priests, and the realm. */
  private minds(h: Homestead, st: HomeState, v: VillageState, day: number, n: number, r: () => number): void {
    const now = day * DAY, has = (k: Matter['kind']) => v.matters.some((m) => m.kind === k);
    if (!v.wall && !has('wall') && n >= 6 && (v.raids >= V.WALL.raids || n >= V.WALL.from) && now - (v.asked ?? -1e12) > V.WALL.again * DAY) {
      v.asked = now;
      v.matters.push({ kind: 'wall', by: now + V.VOTE_D * DAY });
      this.tell(st, `They want to talk about a wall. It is to be voted on, in ${V.VOTE_D} days.`);
    }
    if (!v.works.temple && !has('temple') && !v.priest && n >= V.WORKS.temple.from && st.land!.faith && r() < V.PRIEST) {
      v.matters.push({ kind: 'temple', by: now + 20 * DAY });
      this.tell(st, `A priest of ${st.land!.faith} has come, and asks for ground for a temple. ${r() < 0.5 ? 'There is a plan of it, drawn on the back of a hymn.' : 'They have already taken their boots off on the best of it.'}`);
    }
    if (n >= V.VILLAGE && !v.village) {
      v.village = true;
      this.tell(st, `There are so many hearths about now that ${this.name(h)} is called a village. It is on a map, slightly in the wrong place.`);
      if (st.land!.realm) {
        v.matters.push({ kind: 'claim', by: now + V.CLAIM.answer * DAY });
        this.tell(st, `And ${st.land!.realm.name} has noticed. A man on a clean horse asks whose it is.`);
      }
    }
    if (n >= V.TOWN && !v.town) {
      v.town = true;
      this.tell(st, `${this.name(h)} is a town. Nobody can say on which day it happened, but there is somebody now whom nobody knows.`);
    }
    // A town that is the poorer for it sends to say so.
    if (!has('rival') && !(v.trade && now < v.trade.until) && now - (v.talked ?? -1e12) > V.OUTDOES.again * DAY && this.s.markets.nodes) {
      const own = this.market(h), worst = own?.nb.map(([i]) => this.s.markets.nodes![i]).filter((m) => m && !m.mine).map((m) => ({ m, x: this.outdoes(h, m) })).sort((a, b) => b.x - a.x)[0];
      if (worst && worst.x >= V.OUTDOES.talk) {
        v.talked = now;
        v.matters.push({ kind: 'rival', by: now + 20 * DAY, town: { id: worst.m.id, name: worst.m.name } });
        this.tell(st, `Three merchants have come from ${worst.m.name}, in one cart. They would like to talk about prices. They have brought a cheese, which is from here.`);
      }
    }
    for (const m of [...v.matters]) if (now >= m.by) this.settles(h, st, v, m, n, now);
    // What is owed the realm.
    const q = v.realm;
    if (q?.how === 'free' && q.due !== undefined && now >= q.due) {
      const sum = V.CLAIM.free(n);
      q.due = now + 365 * DAY;
      if (v.box >= sum) v.box -= sum;
      else {
        v.realm = { how: 'refused', men: now + this.men(r) * DAY };
        this.tell(st, `The year's money for ${st.land!.realm!.name} was ${moneyText(sum)}, and there was not so much in the box. They have taken it for an answer.`);
      }
    }
  }
  private men(r: () => number): number {
    return V.CLAIM.men[0] + r() * (V.CLAIM.men[1] - V.CLAIM.men[0]);
  }
  /** A matter comes to its day. */
  private settles(h: Homestead, st: HomeState, v: VillageState, m: Matter, n: number, now: number): void {
    v.matters = v.matters.filter((x) => x !== m);
    if (m.kind === 'wall') {
      const r = this.rnd(h, 'vote', Math.floor(now / DAY)), heads = this.s.neighbours.heads(h.id), yes = heads.filter((p) => r() < V.forWall(v.raids, valuesOf(p)) + (m.lean ?? 0)).length;
      if (yes * 2 > heads.length) {
        // (Short of the coin, it is done all the same, out of what comes in, and takes the longer.)
        v.wall = { done: now + (V.WALL.days + Math.max(0, V.WALL.cost - v.box) / (n + 1)) * DAY };
        v.box = Math.max(0, v.box - V.WALL.cost);
        this.tell(st, `They voted for the wall, ${yes} to ${heads.length - yes}. Those who were against it are to have the gates.`);
      } else this.tell(st, `They voted against a wall, ${heads.length - yes} to ${yes}. "We came here to be out of one," said somebody.`);
    } else if (m.kind === 'temple') {
      // (Nobody having said no, it is taken for a yes.)
      this.temple(h, v, now);
      this.tell(st, 'Nobody having said that the priest could not, the priest has begun.');
    } else if (m.kind === 'rival') {
      if (this.rnd(h, 'rival', Math.floor(now / DAY))() < 0.5) v.raids = Math.min(6, v.raids + 1);
      this.tell(st, `The merchants of ${m.town!.name} had no answer, and have gone home. They left the cheese.`);
    } else {
      v.realm = { how: 'sworn' };
      this.tell(st, v.led ? `${v.led.name} has sworn for the place to ${st.land!.realm!.name}, and has a hat for it.` : `As nobody answered, ${st.land!.realm!.name} has written the place down as its own. It takes a third of the dues.`);
    }
  }
  private temple(h: Homestead, v: VillageState, now: number): void {
    v.works.temple = { x: h.x, y: h.y, done: now + V.WORKS.temple.days * DAY };
    const land = this.s.homeWorld.state(h).land;
    v.priest = { ...someone({ s: this.s }, `village:${h.id}`, 'priest', 0, 'priest', { x: h.x, y: h.y, z: null }), template: 'priest', ...(land?.faith ? { faith: land.faith } : {}), household: 'the temple', age: 44 };
  }
  private chooses(h: Homestead, v: VillageState, t: number): void {
    const best = this.s.neighbours.heads(h.id).sort((a, b) => valuesOf(b).honesty + valuesOf(b).loyalty - valuesOf(a).honesty - valuesOf(a).loyalty)[0];
    v.led = { name: best?.name ?? 'the eldest of them', t };
    v.doors = 'open';
    v.dues = 'fair';
  }

  // ---- What stands ------------------------------------------------------------------------------------------------------------

  /** The wanderer is there to see it go up. */
  private shown(h: Homestead): boolean {
    return this.s.state.mode === 'local' && this.g.z === null && chebXY(h.x, h.y, this.g.px, this.g.py) <= V.reach(V.MOST) + 40;
  }
  private wallName(h: Homestead): { wall: string; roof: Roof['material'] } {
    const w = this.s.neighbours.of(h.id)[0]?.site.walls ?? 'log';
    return { log: { wall: 'wall_log', roof: 'shingle' as const }, stone: { wall: 'wall_stone', roof: 'thatch' as const }, adobe: { wall: 'wall_adobe', roof: 'thatch' as const } }[w];
  }
  private key(h: Homestead, id: V.WorkId): string {
    return `village:${h.id}:${id}`;
  }
  /** Clear level ground for it, the nearest to where it is wanted. */
  private ground(h: Homestead, v: VillageState, w: V.WorkDef, q0: Raised): [number, number] | null {
    const { x, y } = q0;
    const on = q0.there ? null : this.front(h, w);
    if (on) return on;
    const [W, H] = w.size, far = V.reach(this.n(h)), taken = (Object.entries(v.works) as [V.WorkId, Raised][]).filter(([, q]) => q.up);
    let best: [number, number] | null = null, d = Infinity;
    for (let b = h.y - far; b <= h.y + far; b += 2) for (let a = h.x - far; a <= h.x + far; a += 2) {
      const e = Math.hypot(a + W / 2 - x, b + H / 2 - y);
      if (e >= d || (chebXY(a + (W >> 1), b + (H >> 1), h.x, h.y) < HOME_R + 7) || taken.some(([id, q]) => a < q.x + V.WORKS[id].size[0] + 2 && a + W + 2 > q.x && b < q.y + V.WORKS[id].size[1] + 2 && b + H + 2 > q.y)) continue;
      if (!this.s.neighbours.open(a - 1, b - 1, a + W, b + H + 1)) continue;
      [best, d] = [[a, b], e];
    }
    return best;
  }
  /** Set up on the ground: walls, floor, door, and what is in it. */
  private raise(h: Homestead, v: VillageState, id: V.WorkId, w: Raised): boolean {
    const g = this.g, def = V.WORKS[id], at = this.ground(h, v, def, w), [W, H] = def.size, { wall } = this.wallName(h);
    if (!at) return false;
    const [x0, y0] = at, door = x0 + (W >> 1);
    for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) {
      const a = x0 + x, b = y0 + y, out = x < 0 || y < 0 || x === W || y === H, edge = !out && (!x || !y || x === W - 1 || y === H - 1);
      g.map.setObjectAt(a, b, null, out ? 0 : edge ? objectId(a === door && y === H - 1 ? 'door' : wall)! : 0);
      if (!out && (!edge || (a === door && y === H - 1))) g.map.setGroundKept(a, b, G('floor_earth'));
    }
    for (const [x, y, name] of def.things) g.map.setObjectAt(x0 + x, y0 + y, null, objectId(name)!);
    Object.assign(w, { x: x0, y: y0, up: true });
    w.set = true;
    this.s.neighbours.changed();
    return true;
  }
  private roofs(h: Homestead, v: VillageState): void {
    const m = this.g.map, { roof } = this.wallName(h);
    for (const [id, w] of Object.entries(v.works) as [V.WorkId, Raised][]) {
      const k = this.key(h, id), [W, H] = V.WORKS[id].size;
      if (!w.up || !w.set || m.roofs.has(k) || m.roofsGone.has(k) || !m.loaded(w.x, w.y)) continue;
      const e = Math.round(m.elev(w.x, w.y));
      m.roofs.set(k, { id: k, x0: w.x, y0: w.y, w: W, h: H, cover: new Uint8Array(W * H).fill(1), floorM: e, heightM: e + 4, storeys: 1, shape: 'gable', material: roof, ridge: W >= H ? 'ew' : 'ns' });
    }
  }
  /** The wall about it: a ring of stakes, a gate at each quarter, where the land will take it. */
  private ring(h: Homestead, v: VillageState): void {
    const g = this.g, R = (v.wall!.up ??= Math.max(46, ...this.s.neighbours.of(h.id).map((n) => chebXY(n.site.x, n.site.y, h.x, h.y) + 19))), stake = objectId('palisade')!;
    for (let k = -R; k <= R; k++) for (const [x, y] of [[h.x + k, h.y - R], [h.x + k, h.y + R], [h.x - R, h.y + k], [h.x + R, h.y + k]]) {
      // (Six paces open at the middle of each side: the gates, which have not been agreed about.)
      if (Math.abs(k) < 3 || !g.map.loaded(x, y) || !g.map.passableAt(x, y, null) || g.map.roofsIn(x, y, x, y).length || (x === g.px && y === g.py) || g.personAt(x, y, null)) continue;
      const on = g.map.objectName(x, y, null);
      if (on === 'palisade' || /door|gate|bed|chest/.test(on) || this.s.farms.plotAt(x, y)) continue;
      g.map.setObjectAt(x, y, null, stake);
    }
  }

  private looked = -1e12;
  private from = '';
  /** Now and then (every quarter of an hour, or as the wanderer comes some way): what has come due is set up where there is somebody to see it, and newcomers find their ground. */
  tick(now = true): void {
    const s = this.s, g = this.g, from = `${s.state.mode}#${g.px >> 5}#${g.py >> 5}`;
    if (!now && this.now - this.looked < 900 && from === this.from) return;
    this.looked = this.now;
    this.from = from;
    for (const h of s.homesteads.list) {
      const st = s.homeWorld.state(h), v = st.village;
      if (!v) continue;
      this.onMap(h, v);
      if (!this.shown(h)) continue;
      this.plans.looks(h);
      if (chebXY(h.x, h.y, g.px, g.py) <= 90) v.seen = this.now;
      for (const seed of [...v.waiting]) {
        const n = s.neighbours.settle(h, s.neighbours.propose(seed, s.neighbours.of(h.id)[0]?.site.walls ?? 'log').site, st.land?.culture ?? 0, V.reach(this.n(h)));
        v.waiting = v.waiting.filter((x) => x !== seed);
        if (n) g.say(`There are new people at ${this.name(h)}: somebody has put up a tent, and is arguing with it.`);
      }
      for (const [id, w] of Object.entries(v.works) as [V.WorkId, Raised][]) {
        if (w.set || (!w.up && this.now < w.done)) continue;
        const first = !w.up;
        if (this.raise(h, v, id, w) && first) g.say(`The ${V.WORKS[id].name} at ${this.name(h)} is done.${id === 'alehouse' ? ' It has been done for an hour, and is already too loud.' : ''}`);
      }
      for (const q of v.streets ?? []) if (!q.laid && this.lays(h, q, q.paved ? 'cobbles' : 'road')) q.laid = true;
      for (const [id, w] of Object.entries(v.works) as [V.WorkId, Raised][]) if (w.burnt) this.burns(h, v, id, w);
      this.caravans(v);
      this.roofs(h, v);
      if (v.wall && !v.walled && this.now >= v.wall.done) {
        v.walled = this.now;
        g.say(`The wall about ${this.name(h)} is finished. People walk along it, and look at the other side.`);
      }
      if (v.walled) this.ring(h, v);
      this.realmsMen(h, st, v);
    }
  }
  /** Burnt: its walls black and half down, and to be built again. */
  private burns(h: Homestead, v: VillageState, id: V.WorkId, w: Raised): void {
    const m = this.g.map, [W, H] = V.WORKS[id].size, k = this.key(h, id);
    if (w.set) {
      if (!m.loaded(w.x, w.y) || !m.loaded(w.x + W, w.y + H)) return;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const edge = !x || !y || x === W - 1 || y === H - 1;
        m.setObjectAt(w.x + x, w.y + y, null, edge && (x * 7 + y * 5) % 3 ? objectId('ruin_wall')! : (x + y) % 4 ? 0 : objectId('rubble')!);
      }
      m.roofs.delete(k);
    }
    delete v.works[id];
    this.s.neighbours.changed();
  }
  private cart = -1e12;
  /** A caravan halts here now and then, where there is a market for it. */
  private caravans(v: VillageState): void {
    const hour = (this.now % DAY) / 3600, e = this.s.events;
    if (!v.market || this.now - this.cart < 6 * DAY || hour < 8 || hour > 16 || e.pressing()) return;
    this.cart = this.now;
    void e.sendFor('caravan', 'wilds');
  }
  /** For the travel map's list of places. */
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    return this.s.homesteads.list.filter((h) => this.n(h) >= 3).map((h) => {
      const [lon, lat] = this.s.homesteads.lonLat(h), v = this.of(h);
      return { id: this.marketId(h), name: this.name(h), note: `your ${v.town ? 'town' : v.village ? 'village' : 'hamlet'}`, lon, lat };
    });
  }
  /** A village is a settlement like any: its law, and its name on the map (game/game.ts, `sites`). */
  private onMap(h: Homestead, v: VillageState): void {
    const g = this.g, id = this.marketId(h), had = g.sites.find((x) => x.id === id), land = this.s.homeWorld.state(h).land;
    if (!v.village) return;
    // (What is to be had in it, on foot as in the view of it.)
    if (this.shown(h)) this.s.rememberSite(this.plans.site(id)!);
    if (had) return void Object.assign(had, { name: this.name(h), tier: v.town ? 'town' : 'village' });
    g.sites.push({ id, mine: true, name: this.name(h), tier: v.town ? 'town' : 'village', x: (h.x + 0.5) * TILE_M, y: -(h.y + 0.5) * TILE_M, radiusM: V.reach(this.n(h)) * TILE_M, ...(land?.realm ? { realm: land.realm } : {}), ...(land?.region ? { region: land.region } : {}) });
  }
  /** Those who keep a thing of the place's: their trade, and their day at it. And the priest. */
  keepers(home: string, people: PlacedPerson[], site: string): void {
    const h = this.s.homesteads.list.find((x) => x.id === home), v = h && this.s.homeWorld.state(h).village;
    if (!h || !v) return;
    for (const [id, w] of Object.entries(v.works) as [V.WorkId, Raised][]) {
      const def = V.WORKS[id];
      if (!w.up || !w.set || !def.trade) continue;
      // (One of a household keeps one thing; whoever is not the head of it, if there is such a one.)
      const others = Object.values(v.works).some((q) => q !== w && q.who?.startsWith(`${site}#`)), gone = w.who && (this.s.people.dead.has(w.who) || !this.s.neighbours.of(home).some((n) => w.who!.startsWith(`${n.site.id}#`)));
      const p = people.find((x) => x.id === w.who) ?? (w.who && !gone || others ? undefined : people.find((x) => x.age >= 18 && x.age < 65 && x.role !== 'head') ?? people.find((x) => x.age >= 18));
      if (!p) continue;
      w.who = p.id;
      p.trade = def.trade;
      const at: Spot = { x: w.x + (def.size[0] >> 1), y: w.y + 2, z: null };
      for (const q of p.plan) if (q.act === 'work') q.at = at;
    }
  }
  /** The priest, by the temple. */
  people(): PlacedPerson[] {
    const out: PlacedPerson[] = [], hour = (this.now % DAY) / 3600;
    for (const h of this.s.homesteads.list) {
      const v = this.s.homeWorld.state(h).village, w = v?.works.temple, p = v?.priest;
      if (!p || !w || !this.shown(h) || this.s.people.dead.has(p.id)) continue;
      const [W, H] = V.WORKS.temple.size, inside: Spot = w.set ? { x: w.x + (W >> 1), y: w.y + 2, z: null } : { x: h.x + HOME_R + 4, y: h.y, z: null }, door: Spot = w.set ? { x: w.x + (W >> 1), y: w.y + H + 1, z: null } : inside;
      const plan: PlanStop[] = [{ from: 0, to: 6, act: 'sleep', place: 'home', at: inside }, { from: 6, to: 12, act: 'work', place: 'temple', at: inside }, { from: 12, to: 14, act: 'leisure', place: 'out', at: door }, { from: 14, to: 21, act: 'work', place: 'temple', at: inside }, { from: 21, to: 24, act: 'sleep', place: 'home', at: inside }];
      Object.assign(p, { plan, home: inside, day: Math.floor(this.now / DAY), at: plan.find((q) => hour >= q.from && hour < q.to)!.at });
      out.push(p);
    }
    return out;
  }

  // ---- The realm's men ------------------------------------------------------------------------------------------------------------

  private realmsMen(h: Homestead, st: HomeState, v: VillageState): void {
    const s = this.s, g = this.g, q = v.realm;
    if (q?.how !== 'refused' || q.men === undefined || v.led) return;
    if (q.here) {
      const left = [...s.people.everyone()].some((r) => r.present && r.p.homeId === 'war:claim' && r.fight && !r.plight);
      if (left || s.justice.held || s.prison.d) return;
      q.here = undefined;
      q.beaten = (q.beaten ?? 0) + 1;
      if (q.beaten >= V.CLAIM.beaten) {
        v.realm = { how: 'own' };
        s.reputation.deed('warrior', 8, 6);
        return g.say(`Nobody else comes. After some weeks there is a letter, which does not mention it at all. ${this.name(h)} belongs to nobody but those who live in it.`);
      }
      q.men = this.now + 30 * DAY;
      return g.say(`They have gone. They will be back, with more of them, in a month or so.`);
    }
    if (this.now < q.men || this.now % DAY < 8 * 3600 || this.now % DAY > 18 * 3600 || s.state.dead || s.battles.b || s.justice.held || s.events.pressing() || chebXY(h.x, h.y, g.px, g.py) > 60) return;
    const here = { x: g.px, y: g.py, z: null }, n = 4 + 2 * (q.beaten ?? 0);
    const came = comeUpon(s, Array.from({ length: n }, (_, i) => ({ ...someone({ s }, `claim:${h.id}:${Math.floor(this.now / DAY)}`, 'man', i, i ? 'man-at-arms' : 'sergeant', here), template: 'guard', homeId: 'war:claim', skill: 42 })), 'arrest');
    if (!came.length) return;
    q.here = true;
    this.folk = came;
    g.say(`"In the name of ${st.land!.realm!.name}," says the one in front, and then reads the rest of it off a piece of paper. There are ${came.length} of them, and it comes to this: that the land is not yours. (Yield, and it is theirs.)`, undefined, 'hurt');
  }
  private folk: PlacedPerson[] = [];
  menHere(): PlacedPerson[] {
    return this.s.homesteads.list.some((h) => this.s.homeWorld.state(h).village?.realm?.here) ? this.folk : [];
  }
  /** Taken by them: it is the realm's (game/law/justice.ts, `arrest`). */
  taken(): void {
    for (const h of this.s.homesteads.list) {
      const v = this.s.homeWorld.state(h).village;
      if (v?.realm?.here) v.realm = { how: 'sworn' };
    }
  }

  // ---- The window (screens/village.ts) -------------------------------------------------------------------------------------------------

  /** One where the wanderer is, or the nearest. */
  here(): Homestead | undefined {
    const g = this.g, d = (h: Homestead) => chebXY(h.x, h.y, g.px, g.py);
    return [...this.s.homesteads.list].filter((h) => this.n(h) && d(h) < V.reach(V.MOST) + 40).sort((a, b) => d(a) - d(b))[0];
  }
  sections(h: Homestead): Section[] {
    const v = this.of(h), n = this.n(h), g = this.gives(h), lead = !v.led, out: Section[] = [], money = this.inv?.money() ?? 0, st = this.s.homeWorld.state(h), realm = st.land?.realm?.name ?? 'the realm', act = (id: string, label: string, why: string | null = null, sure = false): Act => ({ id: `vl:${id}`, label, why, ...(sure ? { sure } : {}) });
    const hamlet = this.s.neighbours.hamlet(h.id), days = (t: number) => Math.max(1, Math.ceil((t - this.now) / DAY));
    out.push({
      title: hamlet ? `${hamlet}, a ${v.town ? 'town' : v.village ? 'village' : 'hamlet'}` : 'Your neighbours', lines: [
        `${n} household${n === 1 ? '' : 's'}${v.waiting.length ? `, and ${v.waiting.length} on the way` : ''}. The land could keep ${this.keeps(h)}. ${this.held(h)}`, V.landWords(g), V.likeWord(v.likes),
        ...(v.led ? [`${v.led.name} speaks for the place.`] : []), ...(v.realm ? [{ sworn: `It is sworn to ${realm}, which has a third of the dues.`, free: `It pays ${realm} to be let alone: ${moneyText(V.CLAIM.free(n))} a year, out of the box.`, refused: `${cap(realm)} has been refused, and will send somebody.`, own: 'It belongs to nobody but those who live in it.' }[v.realm.how]] : []),
      ],
      acts: hamlet ? [act('plan', `Look over the plan of ${this.name(h)}`, this.s.state.mode === 'local' && this.g.z !== null ? 'Not from in here.' : null)] : [],
    });
    for (const m of v.matters) out.push(m.kind === 'rival' ? {
      title: `The merchants of ${m.town!.name}`, lines: [`They say that you sell for less than it costs them to get up in the morning, and that it cannot go on. They will wait ${days(m.by)} days for an answer.`],
      acts: lead ? [act('rival:pact', 'Agree on prices with them, and sell less'), act('rival:push', 'Sell for less still')] : [],
    } : m.kind === 'wall' ? {
      title: 'A wall', lines: [`Whether to have one is to be voted on in ${days(m.by)} days. It would cost ${moneyText(V.WALL.cost)} out of the box, and ${V.WALL.days} days.`],
      acts: m.spoke ? [] : [act('wall:for', 'Speak for it (Leadership)'), act('wall:against', 'Speak against it (Leadership)')],
    } : m.kind === 'temple' ? {
      title: 'A temple', lines: [`A priest of ${st.land?.faith ?? 'the faith'} asks for ground, and would raise it with their own people's hands and coin.`], acts: lead ? [act('temple:yes', 'Let them have it'), act('temple:no', 'Send them on', null, true)] : [],
    } : {
      title: `What ${realm} wants`, lines: [`${cap(realm)} would have it known whose this is. An answer is looked for within ${days(m.by)} days.`],
      acts: lead ? [act('claim:swear', `Swear for it to ${realm} (a third of the dues, and a title)`), act('claim:pay', `Pay to be let alone (${moneyText(V.CLAIM.free(n))} a year, out of the box)`, v.box < V.CLAIM.free(n) ? 'There is not so much in the box.' : null), act('claim:no', 'Tell them that it is nobody\'s', null, true)] : [],
    });
    if (hamlet) {
      const doing = (Object.entries(v.works) as [V.WorkId, Raised][]).filter(([, w]) => !w.up), up = this.up(h);
      out.push({
        title: 'What is built', lines: [up.length || v.walled ? `${cap(listAnd([...up.map((id) => this.a(V.WORKS[id].name)), ...(v.walled ? ['a wall'] : [])]))}.` : 'Nothing yet but houses.', ...doing.map(([id, w]) => `${cap(this.a(V.WORKS[id].name))} is being built: ${days(w.done)} days yet.`), ...(v.wall && !v.walled ? [`The wall is going up: ${days(v.wall.done)} days yet.`] : []), 'What is built belongs to the place, whoever paid for it. Left to themselves they build what they need, when there is enough in the box.'],
        acts: [
          ...doing.map(([id]) => act(`help:${id}`, `Work on the ${V.WORKS[id].name} with them (${V.LENDS.hours} hours)`, this.now % DAY > 17 * 3600 || this.now % DAY < 6 * 3600 ? 'Not by this light.' : null)),
          ...this.s.hamlet.view(h)!.works.filter((w) => !w.up).map((w) => act(`common:${w.id}`, `Have a ${w.name.toLowerCase()} made (${w.cost})`, w.why)),
          ...Object.values(V.WORKS).filter((w) => w.id !== 'temple' && !v.works[w.id]).map((w) => act(`build:${w.id}`, `Pay for ${this.a(w.name)} (${moneyText(w.cost)})`, V.lacks(w, g) ?? (n < Math.max(3, w.from - 3) ? 'There are too few here to keep it.' : money < w.cost ? 'You have not the coin.' : null))),
        ],
      });
    }
    if (hamlet) {
      const ss = v.streets ?? [], why = this.whyNoStreet(h, this.g.px, this.g.py), M = this.s.markets, m = this.market(h);
      if (lead) {
        const r = this.rnd(h, 'names', Math.floor(n / 2));
        out.push({
          title: 'What it is called', lines: [v.name ? `It is called ${v.name}.` : 'Nothing has been agreed. There are several opinions.'],
          acts: [...V.suggests(g, this.s.player?.get(Identity)?.d.given ?? 'Wanderer', (k) => Math.floor(r() * k)).filter((x) => x !== v.name).map((x) => act(`name:${x}`, x)), { ...act('name', 'Call it that'), ask: 'Something of your own' }],
        });
        out.push({
          title: 'Streets', lines: [ss.length ? `${ss.length === 1 ? 'The main street runs' : `There are ${ss.length}: the main one runs`} ${ss.find((q) => q.main)?.dir === 'ns' ? 'north and south' : 'east and west'}${ss.every((q) => q.paved) ? ', and is cobbled' : ''}. Trade goes by the middle of it, and houses on the others, and at its ends.` : `There is none yet. Stand where the main street should run, and say which way. Trade will go on it, and the houses after. (Left to themselves, they pace one out at ${V.STREETS.own} households.)`],
          acts: (['ew', 'ns'] as const).map((d) => act(`street:${d}`, `${ss.length ? 'A side street' : 'The main street'} through here, ${d === 'ew' ? 'east and west' : 'north and south'}`, why)),
        });
      }
      if (m) out.push({ title: 'The market', lines: [`It brings in some ${moneyText(Math.round(this.brings(h, v)))} a month.${v.trade && this.now < v.trade.until ? (v.trade.how === 'pact' ? ' You have agreed to sell less.' : ' You are selling for as little as you can.') : ''}`, ...M.tradeLines(m, 5), ...m.nb.map(([i]) => M.nodes![i]).filter((q) => q && !q.mine && this.outdoes(h, q) >= 2).map((q) => `${q.name} is the poorer for it.`)], acts: [] });
    }
    if (lead) out.push({
      title: 'You speak for it', lines: [`In the box there is ${v.box >= 1 ? moneyText(Math.floor(v.box)) : 'nothing'}. The dues are ${v.dues}: ${moneyText(V.DUES[v.dues].each)} a month from each house. ${{ ask: 'Whoever would live here asks you first.', open: 'Anybody may come and live here.', shut: 'Nobody new may come.' }[v.doors]}`],
      acts: [
        ...(['light', 'fair', 'hard'] as const).filter((d) => d !== v.dues).map((d) => act(`dues:${d}`, `Make the dues ${d}`)), ...(['ask', 'open', 'shut'] as const).filter((d) => d !== v.doors).map((d) => act(`doors:${d}`, { ask: 'Have them ask you first', open: 'Let anybody come', shut: 'Let nobody new come' }[d])),
        act('take', `Take ${moneyText(Math.min(100, Math.floor(v.box)))} out of the box`, v.box < 1 ? 'There is nothing in it.' : null), act('give', `Put ${moneyText(50)} in the box`, money < 50 ? 'You have not so much.' : null),
        act('down', 'Let somebody else do it, and only live here', n < 3 ? 'There is hardly anybody to do it.' : null, true),
      ],
    });
    else out.push({ title: 'You live here', lines: ['Your homestead is yours. The rest is their business, and they will tell you about it at length.'], acts: [act('back', 'Offer to speak for the place (Leadership)', this.now - Math.max(v.led!.t, v.asked ?? 0) < V.AGAIN_D * DAY ? 'They have only just settled it.' : null)] });
    return out;
  }
  act(h: Homestead, id: string, x = this.g.px, y = this.g.py): string {
    const o = this.sections(h).flatMap((q) => q.acts).find((q) => q.id === id || (q.ask && id.startsWith(`${q.id}:`))), v = this.of(h), s = this.s, [, what, a] = id.split(':'), st = s.homeWorld.state(h), now = this.now, pl = s.player!;
    if (!o) return '';
    if (o.why) return o.why;
    const drop = (k: Matter['kind']) => void (v.matters = v.matters.filter((m) => m.kind !== k));
    switch (what) {
      case 'name': {
        const name = id.slice('vl:name:'.length).replace(/[^\p{L}\p{N} '-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 28);
        if (!name) return 'They wait for the rest of it.';
        v.name = name;
        this.onMap(h, v);
        return `${name}. They try it, several times, in different voices. By evening somebody has painted it on a board, and spelled it nearly right.`;
      }
      case 'plan': return '';
      case 'street':
        this.street(h, x, y, a as V.Street['dir']);
        this.tick();
        return v.streets!.length === 1 ? 'You walk it, and they walk behind you with pegs. It is the main street now. There is nothing on it yet but a dog.' : 'You walk it, and they put in the pegs. Somebody asks what it is a street to. It is a street to the other street.';
      case 'rival': {
        const m = v.matters.find((q) => q.kind === 'rival')!, t = m.town!;
        drop('rival');
        v.trade = { how: a as 'pact' | 'push', until: now + V.OUTDOES.pact * DAY };
        if (a === 'push') v.raids = Math.min(6, v.raids + 1);
        s.law.deed(t, a === 'pact' ? 'was fair with us about prices' : 'sells for less than we can live on', a === 'pact' ? 12 : -15, now);
        s.markets.stir();
        return a === 'pact' ? `You agree to sell less, and they agree to say nothing about the cheese. It holds for a year.` : 'They look at one another. "We have cousins," says the eldest, "who do not work in cheese."';
      }
      case 'wall': {
        const m = v.matters.find((q) => q.kind === 'wall')!, c = check(pl, 'leadership', { difficulty: DC.routine, now }), k = c.grade === 'fine' ? V.SPEAKS.fine : c.ok ? V.SPEAKS.ok : V.SPEAKS.fail;
        m.spoke = true;
        m.lean = k * (a === 'for' ? 1 : -1);
        return c.ok ? 'You say what you think, standing on a barrel. They are quiet, and then several of them say it again to each other in their own words, as if it had been theirs.' : 'You say what you think. The barrel gives way. They are very kind about the barrel.';
      }
      case 'temple':
        drop('temple');
        if (a === 'yes') {
          this.temple(h, v, now);
          s.did('prayer');
          return 'The priest thanks you, and thanks somebody else for you, and begins to pace it out.';
        }
        v.likes = Math.max(0, v.likes + V.LIKES.refused);
        return 'The priest looks at you with great forgiveness, and goes. Some of your neighbours have gone rather quiet.';
      case 'claim':
        drop('claim');
        if (a === 'swear') {
          v.realm = { how: 'sworn' };
          s.reputation.deed('hero', 6, 8, { ...(st.land?.region ? { region: st.land.region } : {}), ...(st.land?.realm ? { realm: st.land.realm } : {}) }, undefined, `was made reeve of ${this.name(h)}`);
          return `You put your hand on something, and say some words, and are the Reeve of ${this.name(h)}. There is no pay. There is a stick.`;
        }
        if (a === 'pay') {
          v.box -= V.CLAIM.free(this.n(h));
          v.realm = { how: 'free', due: now + 365 * DAY };
          return 'He counts it, and writes you a receipt, on which it says that it is a gift.';
        }
        v.realm = { how: 'refused', men: now + this.men(this.rnd(h, 'men', Math.floor(now / DAY))) * DAY };
        return 'He writes that down as well. "Nobody\'s," he says. "I see. I will tell them to ask for nobody."';
      case 'help': {
        const w = v.works[a as V.WorkId]!;
        w.done -= V.LENDS.days * DAY;
        pl.get(Skills)?.practise('carpentry', 1.2, now);
        v.likes = Math.min(100, v.likes + 1);
        s.advance(V.LENDS.hours * 3600);
        this.tick();
        return w.up ? 'You are there when the last of it goes on, and everybody stands back, and somebody says that it leans. It does not lean.' : 'You carry one end of things for four hours. Somebody tells you how they would have done it, which is how it is being done.';
      }
      case 'common': return s.hamlet.order(h, a as never, x, y);
      case 'build': {
        const w = V.WORKS[a as V.WorkId];
        this.inv!.pay(w.cost);
        pl.changed();
        // (Asked for on the street, it goes on the street; anywhere else, where it was asked for.)
        const q = v.streets?.find((z) => z.main), by = !!q && (q.dir === 'ew' ? Math.abs(y - q.y) < 12 : Math.abs(x - q.x) < 12);
        v.works[w.id] = { x, y, done: now + w.days * DAY, ...(by ? {} : { there: true }) };
        v.likes = Math.min(100, v.likes + 3);
        return `You pay for it, and say where. They will have ${this.a(w.name)} up in ${w.days} days, as near to here as there is level ground. ${w.about}`;
      }
      case 'dues':
        v.dues = a as V.Dues;
        return a === 'light' ? 'They are so pleased that they wonder whether something is wrong.' : a === 'hard' ? 'Nobody says anything. It is a village, so you hear exactly what nobody says.' : 'They grumble, and pay.';
      case 'doors':
        v.doors = a as VillageState['doors'];
        return { ask: 'They will send people to you.', open: 'It is cried at the crossroads. Somebody has added "bring a cow".', shut: 'A hurdle is put across the road. It is only a hurdle, but people see what is meant.' }[v.doors];
      case 'take': {
        const sum = Math.min(100, Math.floor(v.box));
        v.box -= sum;
        v.likes = Math.max(0, v.likes + sum * V.LIKES.taken);
        this.inv!.earn(sum);
        pl.changed();
        return `${cap(moneyText(sum))}. There is a button in there as well. There is always a button.`;
      }
      case 'give':
        this.inv!.pay(50);
        v.box += 50;
        v.likes = Math.min(100, v.likes + 1.5);
        pl.changed();
        return 'Somebody sees you do it. By evening it was a hundred.';
      case 'down':
        this.chooses(h, v, now);
        return `You tell them that somebody else had better do it. There is a silence, and then they all look at ${v.led!.name}, who has been looking at the floor. Your house is your own. In the morning nobody knocks.`;
      case 'back': {
        v.asked = now;
        const c = check(pl, 'leadership', { difficulty: DC.routine + (v.likes > 60 ? 10 : 0), now });
        if (!c.ok) return `They think about it, and look at ${v.led!.name}, and say that things are quite all right as they are.`;
        const who = v.led!.name;
        v.led = undefined;
        v.doors = 'ask';
        return `${who} gives you the key of the box at once, before you have finished, and goes home whistling.`;
      }
    }
    return '';
  }
  /** Robbers have come (game/home/home-world.ts). */
  raided(h: Homestead): void {
    const v = this.s.homeWorld.state(h).village;
    if (v) v.raids = Math.min(6, v.raids + 1);
  }
  walled(h: Homestead): boolean {
    return !!this.s.homeWorld.state(h).village?.walled;
  }
  title(): string | null {
    const h = this.s.homesteads.list.find((x) => this.s.homeWorld.state(x).village?.realm?.how === 'sworn' && this.leads(x));
    return h && this.s.player?.get(Identity) ? `Reeve of ${this.name(h)}.` : null;
  }

  // ---- For trying it out (game/testing.ts) -------------------------------------------------------------------------------------------------

  trial(what: string): string {
    const h = this.here() ?? this.s.homesteads.list[0], s = this.s;
    if (!h) return 'You have no homestead.';
    const v = this.of(h), st = s.homeWorld.state(h);
    if (what === 'grow') {
      for (let i = 0; i < 3; i++) v.waiting.push(hashString(`${h.id}#trial#${this.now}#${i}`));
      this.tick();
      for (const n of s.neighbours.of(h.id)) n.came = Math.min(n.came, this.now - 50 * DAY);
      return `Three more households. There are ${this.n(h)} now. (Their houses go up as you look away.)`;
    }
    if (what === 'build') {
      for (const w of Object.values(v.works)) if (!w.up) w.done = this.now;
      if (v.wall && !v.walled) v.wall.done = this.now;
      this.tick();
      return 'What was being built is done.';
    }
    if (what === 'town') {
      const g = this.gives(h);
      for (let i = 0; i < 22 - this.n(h); i++) v.waiting.push(hashString(`${h.id}#town#${this.now}#${i}`));
      for (const w of Object.values(V.WORKS)) if (w.id !== 'temple' && !v.works[w.id] && !V.lacks(w, g)) v.works[w.id] = { x: h.x, y: h.y, done: this.now };
      if (!v.streets?.length) this.street(h, h.x, h.y + HOME_R + 12, 'ew');
      v.village = v.town = true;
      v.box += 500;
      this.tick();
      for (const n of s.neighbours.of(h.id)) n.came = Math.min(n.came, this.now - 50 * DAY);
      this.sells(h, st, v, this.n(h));
      return `A town, or as much of one as there was ground for: ${this.n(h)} households. (Walk about it; houses go up as you look away.)`;
    }
    if (what === 'box') {
      v.box += 800;
      return 'Eight hundred in the box.';
    }
    if (what === 'men') {
      if (v.realm?.how !== 'refused') return 'No realm has been refused.';
      v.realm.men = this.now;
      return 'They come, by day, when you are at home.';
    }
    if (v.matters.some((m) => m.kind === what)) return 'It is being talked of.';
    if (what === 'claim' && !st.land?.realm) return 'No realm reaches here.';
    const own = this.market(h), t = own && this.s.markets.nodes![own.nb[0]?.[0]];
    if (what === 'rival' && !t) return 'There is no market here that anybody could mind.';
    v.matters.push({ kind: what as Matter['kind'], by: this.now + 5 * DAY, ...(what === 'rival' ? { town: { id: t!.id, name: t!.name } } : {}) });
    return 'They want to talk to you about it. (Your homestead, and then the village.)';
  }
}
