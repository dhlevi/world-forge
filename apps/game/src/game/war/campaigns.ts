/**
 * The realms' wars on the ground (docs/design/armies.md, stage A1): their armies, which march the roads between the towns with their men,
 * food and spirit, meet in battle, and sit down before the enemy's towns; the towns that fall, sacked or not, and what a peace gives back;
 * realms that lose their last town and are no more; and the risings after, which may bring them back, or make a new realm. Who is at war
 * with whom is game/economy/realms.ts; the numbers are rules/war.ts.
 *
 * A town that changes hands does so in the markets' own list (`Markets.hold`), so that its prices, coin, tolls, law and talk go with it.
 * A day at a time, for all the wars of the world, near and far, from the seed: the same world has the same wars, but for what the
 * wanderer does.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import type { MarketNode, RealmNode } from '../../worker/protocol';
import { an, cap, DAY, kmBetween, listAnd, spoken } from '../../util';
import { startDay } from '../weather/calendar';
import { RAISED } from '../../rules/realm';
import * as W from '../../rules/war';
import { linesKm } from '../../rules/battle';
import type { WarState } from '../economy/realms';
import type { PlaySession } from '../session';

export interface Army {
  id: string;
  realm: number;
  /** Who leads it. */
  by: string;
  men: number;
  /** The men it set out with. */
  full: number;
  food: number;
  spirit: number;
  /** The town it is at, or left last; and the one it is bound for on this leg of its way. */
  at: string;
  to?: { id: string; left: number; arrives: number };
  /** `breach`: what the mines have done to the wall, or the mending of it: added to the chance of a storming (game/war/sieges.ts). */
  siege?: { since: number; garrison: number; stores: number; breach?: number };
  /** Going home. */
  home?: true;
  /** Staying where it is till then (a town newly taken). */
  rest?: number;
  /** Led by the wanderer (game/war/command.ts): it does as it is told. Who had it before; and the town it is to go to. */
  led?: true;
  second?: string;
  bound?: string;
}
/** A battle, or a storming, that waits for the wanderer, who will be in it (game/war/battles.ts). `a` besieges the town, or is the first of two. */
export interface Pending {
  kind: 'field' | 'storm';
  a: string;
  b?: string;
  town: string;
  day: number;
}
export interface Held {
  /** The realm that has it, the realm it was the seed's town of, and since when. */
  realm: number;
  was: number;
  since: number;
  sacked?: number;
}
export interface WarNews {
  t: number;
  text: string;
  lon: number;
  lat: number;
}
export interface CampaignsData {
  n: number;
  day: number;
  armies: Army[];
  held: Record<string, Held>;
  /** Realms with no town left: since when, and who had the last of them. */
  gone: Record<number, { t: number; by: number }>;
  /** Realms made in play: the realm each broke from, its name and its first town. */
  born: { id: number; from: number; name: string; town: string }[];
  /** By realm at war: the men first sent, the men lost, and the day its last army was broken. */
  toll: Record<number, { sent: number; lost: number; broken?: number }>;
  news: WarNews[];
  /** The villages about a town raided by an army that sat down before it: when, and by which realm (the latest few). */
  raids: Record<string, { t: number; by: number }[]>;
  /** Towns sacked, and when (those given back too). */
  sacked: Record<string, number>;
  pending?: Pending;
  /** The realm that is the wanderer's own (game/story/crown.ts). */
  crown?: number;
}
const NONE = (): CampaignsData => ({ n: 0, day: -1, armies: [], held: {}, gone: {}, born: [], toll: {}, news: [], raids: {}, sacked: {} });
/** News kept and how long it is talked of; how far word of it goes; told as it happens this near; an army seen on the travel map this near, and a siege. */
const NEWS_MOST = 160, NEWS_D = 100, WORD_KM = 700, TOLD_KM = 120, SEEN_KM = 60, SIEGE_KM = 160;
/** Days caught up at once at most. */
const CATCH_UP = 90;
/** Realms made in play have ids from here. */
const BORN = 1_000_000;

/** A village of the wanderer's, which has a market and is no town yet: no army goes out of its way for it. */
const small = (m: MarketNode): boolean => !!m.mine && m.tier === 'village';

export class Campaigns {
  d: CampaignsData = NONE();
  private applied = false;
  private towns = new Map<number, MarketNode[]>();
  /** The towns before which an army sits, by their id. */
  private before = new Map<string, Army>();

  /** A town fallen, sacked or not; and the villages about one raided (game/war/aftermath.ts). */
  onFall: (m: MarketNode, sacked: boolean) => void = () => {};
  onRaid: (m: MarketNode) => void = () => {};
  /** An army raised for the wanderer's own realm (game/story/crown.ts). */
  onCrown: (a: Army) => void = () => {};
  /** What an army has come to, for the one who leads it (game/war/command.ts). */
  onArmy: (a: Army, what: 'took' | 'won' | 'lost' | 'thrown' | 'lifted') => void = () => {};
  /** Whether a battle is to wait for the wanderer, who will be in it (game/war/battles.ts). */
  waits: (p: Pending) => boolean = () => false;

  constructor(private readonly s: Pick<PlaySession, 'game' | 'realms' | 'markets' | 'travel' | 'o'> & { rule?: Pick<PlaySession['rule'], 'laws'> }) {
    s.realms.strain = (w) => this.strain(w);
    s.realms.onPeace = (w) => this.peace(w);
  }

  // ---- What is known of the world -----------------------------------------------------------------------

  private get nodes(): MarketNode[] {
    return this.s.markets.nodes ?? [];
  }
  private node(id: string): MarketNode | undefined {
    return this.s.markets.at(id);
  }
  name(realm: number): string {
    return spoken(this.s.realms.realm(realm)?.name ?? 'a realm');
  }
  private rnd(key: string): number {
    return (hashString(`${this.s.o.settings.seed}#campaign#${key}`) % 1e6) / 1e6;
  }
  townsOf(realm: number): MarketNode[] {
    return this.towns.get(realm) ?? [];
  }
  private sort(): void {
    this.towns = new Map();
    for (const m of this.nodes) if (m.realm >= 0 && !small(m)) {
      const l = this.towns.get(m.realm);
      if (l) l.push(m);
      else this.towns.set(m.realm, [m]);
    }
  }

  /** A settlement of the wanderer's has become a town, and is one for armies as well (game/home/village.ts). */
  counts(): void {
    if (this.applied) this.sort();
  }

  /** The towns that have changed hands, and the realms made and gone, put upon the seed's (once both are here). */
  private apply(): boolean {
    if (this.applied) return true;
    if (!this.s.markets.nodes || !this.s.realms.info) return false;
    this.applied = true;
    for (const b of this.d.born) this.make(b);
    for (const [id, h] of Object.entries(this.d.held)) this.s.markets.hold(id, h.realm);
    for (const k of Object.keys(this.d.gone)) {
      const r = this.s.realms.realm(Number(k));
      if (r) r.gone = true;
      this.friends(Number(k));
    }
    this.sort();
    for (const id of Object.keys(this.d.held)) this.borders(this.node(id));
    this.sieges();
    return true;
  }
  /** A realm made in play, like the one it broke from but for its name. */
  private make(b: CampaignsData['born'][number]): RealmNode | null {
    const from = this.s.realms.realm(b.from), at = this.node(b.town);
    if (!from || !at) return null;
    const { rebels: _r, gone: _g, ...rest } = from;
    return this.s.realms.add({ ...rest, id: b.id, name: b.name, lon: at.lon, lat: at.lat, people: at.pop * 12, wealth: (this.s.realms.info?.realms.length ?? 1) - 1, nb: [], rel: {}, claims: [] });
  }
  /** Those who would have a fallen realm back are the rebels of the one that has its towns (game/law/factions.ts). */
  private friends(realm: number): void {
    const by = this.s.realms.realm(this.d.gone[realm]?.by ?? -1);
    if (by && !by.gone) by.rebels = { name: `the friends of ${this.name(realm)}`, cause: `to raise ${this.name(realm)} again, which ${this.name(by.id)} conquered`, unrest: 0.6 };
  }
  /** The realms about a town that has changed hands border one another. */
  private borders(m: MarketNode | undefined): void {
    if (!m) return;
    for (const [i] of m.nb) this.s.realms.border(m.realm, this.nodes[i]?.realm ?? -1);
  }
  private sieges(): void {
    this.before = new Map(this.d.armies.filter((a) => a.siege).map((a) => [a.at, a]));
  }

  // ---- As the days go -----------------------------------------------------------------------------------

  run(): void {
    // (A battle with the wanderer in it: the world waits for that.)
    if (!this.apply() || this.d.pending) return;
    const day = Math.floor(this.s.game.time / DAY);
    if (this.d.day < 0) this.d.day = day - 1;
    if (day <= this.d.day) return;
    for (let k = Math.max(this.d.day + 1, day - CATCH_UP); k <= day && !this.d.pending; k++) {
      this.daily(k);
      this.d.day = k;
    }
    this.d.news = this.d.news.filter((n) => this.s.game.time - n.t < NEWS_D * DAY).slice(-NEWS_MOST);
  }

  private daily(day: number): void {
    this.muster(day);
    for (const a of [...this.d.armies]) if (this.d.armies.includes(a)) this.go(a, day);
    this.meet(day);
    if (day % 30 === 0) this.risings(day);
  }

  /** The armies of the realms at war raised, and those of the realms at peace sent home. */
  private muster(day: number): void {
    const at = new Set(this.s.realms.wars.flatMap((w) => [...w.a, ...w.d]));
    if (this.d.armies.some((a) => !at.has(a.realm))) this.d.armies = this.d.armies.filter((a) => at.has(a.realm));
    for (const k of Object.keys(this.d.toll)) if (!at.has(Number(k))) delete this.d.toll[Number(k)];
    for (const realm of at) {
      const towns = this.townsOf(realm), want = W.armiesOf(towns.length), have = this.d.armies.filter((a) => a.realm === realm).length, r = this.s.realms.realm(realm);
      if (have >= want || !r) continue;
      const first = !this.d.toll[realm], toll = (this.d.toll[realm] ??= { sent: 0, lost: 0 });
      if (!first && (toll.lost > toll.sent * W.BLED || day - (toll.broken ?? -1e9) < W.RAISED_AGAIN_D)) continue;
      for (let i = have; i < (first ? want : have + 1); i++) {
        const n = ++this.d.n, men = Math.round(W.menOf(r.people, want) * (this.s.rule ? RAISED[this.s.rule.laws(realm).levy] : 1) * (0.8 + 0.4 * this.rnd(`men#${n}`))), from = this.front(realm, towns, i);
        if (first) toll.sent += men;
        const ci = r.culture ?? 0, who = personName(ci, false, mulberry32(hashString(`${this.s.o.settings.seed}#marshal#${n}`))).full;
        this.d.armies.push({ id: `a${n}`, realm, by: who, men, full: men, food: W.FOOD_FULL, spirit: W.SPIRIT_FULL, at: from.id });
        if (realm === this.d.crown) this.onCrown(this.d.armies[this.d.armies.length - 1]);
      }
    }
    this.sieges();
  }
  /** Where a realm's armies gather: its greater towns nearest the enemy. */
  private front(realm: number, towns: MarketNode[], i: number): MarketNode {
    const foes = this.s.realms.enemies(realm).flatMap((e) => this.townsOf(e)), step = Math.max(1, Math.floor(foes.length / 40)), some = foes.filter((_, k) => k % step === 0);
    const far = (m: MarketNode): number => some.reduce((d, f) => Math.min(d, kmBetween(m.lon, m.lat, f.lon, f.lat)), 1e6) - Math.min(120, m.pop / 200);
    const by = towns.map((m) => ({ m, d: far(m) })).sort((a, b) => a.d - b.d);
    return by[Math.min(by.length - 1, i * 3)].m;
  }

  private foe(a: number, b: number): boolean {
    return a !== b && b >= 0 && this.s.realms.kind(a, b) === 'war';
  }
  /** Whether an army may go by a town as a friend: its own realm's, or one that is on its side. */
  private friendly(a: Army, realm: number): boolean {
    return realm === a.realm || (realm >= 0 && this.s.realms.sideBySide(a.realm, realm));
  }

  /** The next town on the way to the nearest that `goal` wants, over the roads of its own side (and the sea, dearly). */
  private way(a: Army, goal: (m: MarketNode) => boolean): { next: MarketNode; km: number; sea: boolean } | null {
    const nodes = this.nodes, from = this.s.markets.indexOf(a.at);
    if (from < 0) return null;
    const dist = new Map<number, number>([[from, 0]]), first = new Map<number, { i: number; km: number; sea: boolean }>(), done = new Set<number>(), open: [number, number][] = [[0, from]];
    for (let n = 0; open.length && n < 900; n++) {
      let k = 0;
      for (let j = 1; j < open.length; j++) if (open[j][0] < open[k][0]) k = j;
      const [d, i] = open.splice(k, 1)[0];
      if (done.has(i)) continue;
      done.add(i);
      const m = nodes[i];
      if (i !== from && goal(m)) {
        const f = first.get(i)!;
        return { next: nodes[f.i], km: f.km, sea: f.sea };
      }
      if (i !== from && !this.friendly(a, m.realm) && m.realm >= 0) continue;
      for (const [j, km, sea] of m.nb) {
        if (!nodes[j] || done.has(j) || small(nodes[j])) continue;
        const r = nodes[j].realm;
        if (r >= 0 && !this.friendly(a, r) && !this.foe(a.realm, r)) continue;
        const nd = d + (sea ? km / 3 + 250 : km);
        if (nd >= (dist.get(j) ?? Infinity)) continue;
        dist.set(j, nd);
        first.set(j, i === from ? { i: j, km, sea: !!sea } : first.get(i)!);
        open.push([nd, j]);
      }
    }
    return null;
  }

  private go(a: Army, day: number): void {
    const now = day * DAY;
    if (a.to) {
      if (now < a.to.arrives) return void this.eat(a, W.FORAGE.march);
      a.at = a.to.id;
      delete a.to;
    }
    const m = this.node(a.at);
    if (!m) return this.gone(a, day);
    if (a.siege) return this.siege(a, m, day);
    const own = this.friendly(a, m.realm);
    if (own) {
      const toll = this.d.toll[a.realm];
      a.food = Math.min(W.FOOD_FULL, a.food + W.REST.food);
      a.spirit = Math.min(W.SPIRIT_FULL, a.spirit + W.REST.spirit);
      if (a.men < a.full && toll && toll.lost < toll.sent * W.BLED) a.men = Math.min(a.full, Math.round(a.men + a.full * W.REST.men));
      // (One led by the wanderer goes where and when it is sent.)
      if (a.led && !a.home && (!a.bound || a.bound === a.at)) return;
      // (Winter quarters: none sets out from its own towns.)
      if (a.led && !a.home ? false : a.food < W.FOOD_FULL * 0.8 || a.spirit < 50 || a.men < a.full * 0.5 || now < (a.rest ?? 0) || W.winter(day + startDay(), m.lat)) return;
      delete a.rest;
      delete a.home;
    } else if (!this.eat(a, W.FORAGE.march)) return this.gone(a, day);
    if (a.led && !own && !a.home && a.bound && a.bound !== a.at) return this.sends(a, day);
    if (a.led && !own && !a.home && !a.bound) return;
    if (!own && this.foe(a.realm, m.realm) && !a.home) {
      const garrison = W.garrisonOf(m.pop, m.tier);
      if (!this.before.has(m.id) && (a.led || W.dares(a.men, garrison)) && a.spirit > W.TURN.spirit && a.food > W.TURN.food) {
        a.siege = { since: now, garrison, stores: W.storesOf(this.rnd(`stores#${m.id}#${day}`), this.s.realms.harvest(m.realm)) };
        this.before.set(m.id, a);
        this.s.markets.stir();
        this.raid(a, m, day);
        return this.tell(day, m, `${cap(this.name(a.realm))} has laid siege to ${m.name}: ${Math.round(a.men / 100) * 100 || 100} men under ${a.by}.`);
      }
      a.home = true;
    }
    if (a.led && !a.home) return this.sends(a, day);
    const w = a.home ? this.way(a, (x) => this.friendly(a, x.realm)) : this.way(a, (x) => {
      const by = this.before.get(x.id);
      if (this.friendly(a, x.realm)) return !!by && this.foe(a.realm, by.realm) && a.men > by.men * 0.6;
      return this.foe(a.realm, x.realm) && !by && W.dares(a.men, W.garrisonOf(x.pop, x.tier));
    });
    if (!w) return own ? undefined : this.gone(a, day);
    a.to = { id: w.next.id, left: now, arrives: now + Math.max(1, Math.ceil(w.km / (w.sea ? W.SAIL_KM : W.MARCH_KM))) * DAY };
  }

  /** On its way to where its marshal has sent it. */
  private sends(a: Army, day: number): void {
    const w = this.way(a, (x) => x.id === a.bound);
    if (!w) {
      delete a.bound;
      if (this.d.armies.includes(a)) this.s.game.say('There is no way there for an army. Yours has stopped where it is, and is looking at you.');
      return;
    }
    a.to = { id: w.next.id, left: day * DAY, arrives: day * DAY + Math.max(1, Math.ceil(w.km / (w.sea ? W.SAIL_KM : W.MARCH_KM))) * DAY };
  }
  /** About how many days an army would be on its way to a town; null if it cannot come there. */
  march(a: Army, id: string): number | null {
    const m = this.node(id), at = this.where(a);
    return m && this.way({ ...a, at: a.to?.id ?? a.at }, (x) => x.id === id) ? Math.max(1, Math.ceil((kmBetween(at.lon, at.lat, m.lon, m.lat) * 1.3) / W.MARCH_KM)) : null;
  }
  /** The chance that a storming now would carry the walls. */
  chance(a: Army): number {
    return a.siege ? Math.min(0.95, W.stormChance(a.men, a.spirit, a.siege.garrison) + (a.siege.breach ?? 0)) : 0;
  }
  /** A siege lifted by its marshal's word. */
  lifts(a: Army): void {
    if (!a.siege) return;
    const m = this.node(a.at);
    this.rise(a);
    delete a.bound;
    this.onArmy(a, 'lifted');
    if (m) this.tell(Math.floor(this.s.game.time / DAY), m, `The siege of ${m.name} is lifted, and nobody there can say why.`);
  }

  /** The country about a town burnt by those who have come to besiege it. */
  private raid(a: Army, m: MarketNode, day: number): void {
    if (this.rnd(`raid#${m.id}#${day}`) >= W.RAID.chance) return;
    // (Those of late, and none so old that nothing is left of it but the places nobody came back to.)
    (this.d.raids[m.id] ??= []).push({ t: day * DAY, by: a.realm });
    if (this.d.raids[m.id].length > 4) this.d.raids[m.id].shift();
    this.tell(day, m, `There is smoke all about ${m.name}: ${this.name(a.realm)} is burning the villages there.`);
    this.onRaid(m);
  }

  /** A day's food eaten, `found` of it from the country. Whether it is an army still. */
  private eat(a: Army, found: number): boolean {
    a.food = Math.max(0, a.food - 1 + found);
    if (!a.food) {
      this.loses(a, W.STARVE.men);
      a.spirit = Math.max(0, a.spirit - W.STARVE.spirit);
    }
    return a.men >= W.LEAST_MEN;
  }
  private loses(a: Army, share: number): void {
    const n = Math.round(a.men * share);
    a.men -= n;
    const t = this.d.toll[a.realm];
    if (t) t.lost += n;
  }
  /** An army broken up: its men dead, taken or gone home. */
  private gone(a: Army, day: number): void {
    this.d.armies = this.d.armies.filter((x) => x !== a);
    if (this.before.get(a.at) === a) {
      this.before.delete(a.at);
      this.s.markets.stir();
    }
    const t = this.d.toll[a.realm];
    if (t) t.broken = day;
  }
  private rise(a: Army): void {
    delete a.siege;
    if (this.before.get(a.at) === a) this.before.delete(a.at);
    a.home = true;
    this.s.markets.stir();
  }

  private siege(a: Army, m: MarketNode, day: number): void {
    const s = a.siege!, days = Math.floor(day - s.since / DAY), r = (k: string): number => this.rnd(`${k}#${a.id}#${day}`);
    // (Peace, or the town another's meanwhile.)
    if (!this.foe(a.realm, m.realm)) return this.rise(a);
    if (!this.eat(a, W.FORAGE.siege)) return this.gone(a, day);
    if (a.spirit < W.TURN.spirit || a.food < 1) {
      this.rise(a);
      this.onArmy(a, 'lifted');
      return this.tell(day, m, `The siege of ${m.name} is lifted: the army of ${this.name(a.realm)} has gone home hungry.`);
    }
    if (days % 10 === 9) a.spirit = Math.max(0, a.spirit - 3);
    if (s.stores > 0) s.stores--;
    else {
      s.garrison = Math.max(20, Math.round(s.garrison * 0.97));
      if (r('yield') < W.YIELD_DAY) return this.falls(a, m, day, r('sack') < W.SACK.yield, 'starved into opening its gates');
    }
    if (!a.led && W.stormToday(a.men, a.spirit, s.garrison, days, r('storm')) && !this.held({ kind: 'storm', a: a.id, town: m.id, day })) this.storm(a, m, day, 0);
  }
  /** Whether it waits for the wanderer. (One at a time.) */
  private held(p: Pending): boolean {
    if (this.d.pending || !this.waits(p)) return false;
    this.d.pending = p;
    return true;
  }
  /** The walls tried; `lean`: what somebody in it has added to those outside. Whether they were carried. */
  private storm(a: Army, m: MarketNode, day: number, lean: number): boolean {
    const s = a.siege!, r = (k: string): number => this.rnd(`${k}#${a.id}#${day}`), won = r('carried') < Math.min(0.95, W.stormChance(a.men, a.spirit, s.garrison) + (s.breach ?? 0) + lean);
    this.loses(a, won ? W.STORM.won : W.STORM.lost);
    if (won) {
      this.falls(a, m, day, r('sack') < W.SACK.storm, 'stormed');
      return true;
    }
    this.onArmy(a, 'thrown');
    a.spirit = Math.max(0, a.spirit - 15);
    s.garrison = Math.round(s.garrison * 0.85);
    this.tell(day, m, `The men of ${this.name(a.realm)} went at the walls of ${m.name}, and were thrown back with great loss.`);
    return false;
  }
  /** A way in has been found: the walls are tried now, and the likelier to be carried for it (game/war/sieges.ts). */
  assault(a: Army, by: number): void {
    const m = this.node(a.at), day = Math.floor(this.s.game.time / DAY), p: Pending = { kind: 'storm', a: a.id, town: a.at, day };
    if (!m || !a.siege) return;
    a.siege.breach = (a.siege.breach ?? 0) + by;
    if (!this.held(p)) this.storm(a, m, day, 0);
  }
  /** An enemy's army comes upon one, now (for trying it out: game/testing.ts). */
  clash(a: Army): boolean {
    const m = this.node(a.at), b = this.d.armies.find((x) => x.realm !== a.realm && this.foe(a.realm, x.realm)), day = Math.floor(this.s.game.time / DAY);
    if (!m || !b || this.d.pending) return false;
    if (b.siege) this.rise(b);
    delete b.to;
    Object.assign(b, { at: a.at, men: Math.round(a.men * 1.05), spirit: a.spirit });
    return this.held({ kind: 'field', a: a.id, b: b.id, town: m.id, day });
  }
  /** The battle that waited is fought out; `lean`: what the wanderer has added to the first of the two. Whether that one had the better of it (null: it came to nothing). */
  settle(lean: number): boolean | null {
    const p = this.d.pending, a = p && this.by(p.a), m = p && this.node(p.town);
    delete this.d.pending;
    if (!p || !a || !m) return null;
    if (p.kind === 'storm') return a.siege ? this.storm(a, m, p.day, lean) : null;
    const b = this.by(p.b ?? '');
    return b ? this.battle(a, b, p.day, lean) : null;
  }

  /** A town taken. */
  falls(a: Army, m: MarketNode, day: number, sack: boolean, how: string): void {
    const was = m.realm;
    delete a.siege;
    a.rest = (day + W.STAYS_D) * DAY;
    this.before.delete(m.id);
    if (a.bound === m.id) delete a.bound;
    this.onArmy(a, 'took');
    a.spirit = Math.min(90, a.spirit + 15);
    a.food = Math.max(a.food, 20);
    a.men = Math.max(W.LEAST_MEN, Math.round(a.men * 0.95));
    if (sack) this.d.sacked[m.id] = day * DAY;
    this.tell(day, m, `${m.name} has fallen to ${this.name(a.realm)}, ${how}${sack ? ', and sacked: three days of fire and plunder' : ''}.`, true);
    this.hold(m, a.realm, day);
    if (!this.townsOf(was).length) this.ends(was, a.realm, day, m);
    this.onFall(m, sack);
  }

  /** A town another's from now. */
  private hold(m: MarketNode, realm: number, day: number): void {
    const had = this.d.held[m.id], was = had?.was ?? m.realm;
    if (realm === was) delete this.d.held[m.id];
    else this.d.held[m.id] = { realm, was, since: day * DAY };
    this.s.markets.hold(m.id, realm);
    this.sort();
    this.borders(m);
  }

  /** A realm with no town left is no more: its wars are over, and its friends are rebels in the realm that ended it. */
  private ends(realm: number, by: number, day: number, m: MarketNode): void {
    const r = this.s.realms.realm(realm);
    if (!r) return;
    r.gone = true;
    this.d.gone[realm] = { t: day * DAY, by };
    this.d.armies = this.d.armies.filter((a) => a.realm !== realm);
    this.s.realms.leaves(realm);
    this.friends(realm);
    this.tell(day, m, `${cap(this.name(realm))} is no more. Its last town is ${this.name(by)}'s, and those who would not kneel have taken to the hills.`, true);
  }

  /** Armies that come upon each other: at one town, or on one road from its two ends. */
  private meet(day: number): void {
    const all = this.d.armies;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (!this.d.armies.includes(a) || !this.d.armies.includes(b)) continue;
      const town = !a.to && !b.to && a.at === b.at, road = !!a.to && !!b.to && a.to.id === b.at && b.to.id === a.at;
      if ((town || road) && this.foe(a.realm, b.realm) && !this.held({ kind: 'field', a: a.id, b: b.id, town: a.at, day })) this.battle(a, b, day, 0);
      if (this.d.pending) return;
    }
  }
  private battle(a: Army, b: Army, day: number, lean: number): boolean {
    const k = `${a.id}#${b.id}#${day}`, f = W.fight(a, b, [this.rnd(`x#${k}`), this.rnd(`y#${k}`), this.rnd(`z#${k}`)], [lean, 0]), [win, lose] = f.won ? [a, b] : [b, a], m = this.node(a.at)!;
    const men = a.men + b.men, lifted = lose.siege ? m.name : null;
    this.loses(a, f.a);
    this.loses(b, f.b);
    win.spirit = Math.min(95, win.spirit + 10);
    lose.spirit = Math.max(5, lose.spirit - 28);
    this.tell(day, m, `There has been a battle ${a.to ? `on the road from ${m.name}` : `before ${m.name}`}, ${men > 12000 ? 'the greatest in living memory' : men > 4000 ? 'a great one' : 'a small, hard one'}: ${this.name(win.realm)} has the field, and ${this.name(lose.realm)} left its dead on it.${lifted ? ` The siege of ${lifted} is broken.` : ''}`);
    this.onArmy(win, 'won');
    this.onArmy(lose, 'lost');
    this.beaten(lose, m, day);
    return f.won;
  }
  private beaten(lose: Army, m: MarketNode, day: number): void {
    if (lose.men < W.LEAST_MEN) return this.gone(lose, day);
    if (lose.siege) this.rise(lose);
    lose.home = true;
    // Back the way it came, or to the nearest town of its own.
    const back = this.way(lose, (x) => this.friendly(lose, x.realm));
    if (lose.to) {
      lose.to = { id: lose.at, left: day * DAY, arrives: (day + 2) * DAY };
      return;
    }
    if (back) lose.to = { id: back.next.id, left: day * DAY, arrives: (day + Math.max(1, Math.ceil(back.km / W.MARCH_KM))) * DAY };
    else if (!this.friendly(lose, m.realm)) this.gone(lose, day);
  }

  /** A town made a realm of its own, by the wanderer (game/story/crown.ts): its number; and war with the one it was. */
  founds(id: string, name: string): number | null {
    const m = this.node(id), from = m?.realm ?? -1, day = Math.floor(this.s.game.time / DAY), b = { id: BORN + this.d.born.length, from, name, town: id };
    if (!m || from < 0 || !this.make(b)) return null;
    this.d.born.push(b);
    const r = this.s.realms.realm(b.id);
    // (The country about it too, and everybody with a grudge.)
    if (r) r.people = m.pop * 30;
    this.d.crown = b.id;
    this.hold(m, b.id, day);
    this.tell(day, m, `There is ${an(name)}, since yesterday. Nobody has heard of it, and it has a flag.`, true);
    if (!this.townsOf(from).length) this.ends(from, b.id, day, m);
    else this.s.realms.war(from, b.id, `the war of ${m.name}`);
    return b.id;
  }
  /** Whether the realms and the markets are both here, and set to rights. */
  ready(): boolean {
    return this.apply();
  }
  /** Where a realm is ruled from: the greatest of its towns by its seat. */
  seat(realm: number): MarketNode | undefined {
    const r = this.s.realms.realm(realm);
    return r && [...this.townsOf(realm)].sort((a, b) => kmBetween(a.lon, a.lat, r.lon, r.lat) - a.pop / 2000 - (kmBetween(b.lon, b.lat, r.lon, r.lat) - b.pop / 2000))[0];
  }
  /** Something that all the country will hear of. */
  cries(m: MarketNode, text: string, great = false): void {
    this.tell(Math.floor(this.s.game.time / DAY), m, text, great);
  }
  /** Some of a realm's towns gone their own way together (game/war/rule.ts): a realm, at war with the one it was. Its number. */
  breaks(from: number, towns: MarketNode[], name: string): number | null {
    const day = Math.floor(this.s.game.time / DAY), b = { id: BORN + this.d.born.length, from, name, town: towns[0]?.id };
    if (!b.town || this.nodes.some((x) => x.realm === b.id) || !this.make(b)) return null;
    this.d.born.push(b);
    const r = this.s.realms.realm(b.id), was = this.s.realms.realm(from);
    if (r && was) r.people = Math.round((was.people * towns.length) / (this.townsOf(from).length || 1));
    for (const m of [...towns]) this.hold(m, b.id, day);
    this.s.realms.war(from, b.id, `the war of the two crowns of ${was?.name.replace(/^.* of /, '') ?? 'the country'}`);
    return b.id;
  }
  /** A town goes back to the realm it was of, by its own hand; or to the one that had the last of that. */
  rises(m: MarketNode): void {
    const by = m.realm, day = Math.floor(this.s.game.time / DAY), was = this.d.held[m.id]?.was ?? this.d.born.find((b) => b.id === by)?.from ?? -1, gone = this.d.gone[was];
    if (was < 0 || was === by) return;
    if (gone) {
      // (Nobody has it now but those who would have it back: it is proclaimed again.)
      delete this.d.gone[was];
      const r = this.s.realms.realm(was);
      if (r) delete r.gone;
    }
    this.hold(m, was, day);
    this.tell(day, m, `${m.name} has risen against ${this.name(by)}, and opened its gates to ${this.name(was)}.`);
    if (!this.townsOf(by).length) this.ends(by, was, day, m);
  }
  /** A town emptied and burnt, by others than an army. */
  sacks(m: MarketNode, day: number): void {
    this.d.sacked[m.id] = day * DAY;
    this.tell(day, m, `${m.name} has been sacked, by outlaws. They took the bell.`, true);
    this.s.markets.stir();
    this.onFall(m, true);
  }

  // ---- War and peace -----------------------------------------------------------------------------------

  /** What brings a war's end nearer: towns lost, and men (added to the month's chance). */
  private strain(w: WarState): number {
    let out = 0;
    for (const r of [w.a[0], w.d[0]]) {
      const lost = Object.values(this.d.held).filter((h) => h.was === r && h.realm !== r).length, t = this.d.toll[r];
      if (lost && lost >= (lost + this.townsOf(r).length) / 3) out += W.STRAIN.towns;
      if (t && t.lost > t.sent * W.BLED * 0.8) out += W.STRAIN.blood;
    }
    return out;
  }
  /** The peace: what is kept of what was taken, and what is given back. In words. */
  private peace(w: WarState): string {
    const day = Math.floor(this.s.game.time / DAY), on = (side: number[], other: number[]) => Object.entries(this.d.held).filter(([, h]) => side.includes(h.realm) && other.includes(h.was) && h.since > w.since - DAY);
    const a = on(w.a, w.d), d = on(w.d, w.a), kept: string[] = [], back: string[] = [];
    for (const [list, better] of [[a, a.length >= d.length], [d, d.length > a.length]] as const) for (const [id, h] of list) {
      const m = this.node(id);
      if (!m) continue;
      // (A realm of the wanderer's own gives nothing back at a table.)
      if (h.realm !== this.d.crown && !this.d.gone[h.was] && this.rnd(`back#${id}#${w.id}`) < (better ? W.GIVEN_BACK.better : W.GIVEN_BACK.worse)) {
        this.hold(m, h.was, day);
        back.push(m.name);
      } else kept.push(`${m.name} to ${this.name(h.realm)}`);
    }
    for (const x of this.d.armies) if (x.siege && !this.foe(x.realm, this.node(x.at)?.realm ?? -1)) this.rise(x);
    const few = (l: string[]) => (l.length > 4 ? `${listAnd(l.slice(0, 3))} and ${l.length - 3} more` : listAnd(l));
    return `${kept.length ? ` By its terms ${few(kept)} ${kept.length > 1 ? 'go' : 'goes'} for good.` : ''}${back.length ? ` ${cap(few(back))} ${back.length > 1 ? 'are' : 'is'} given back.` : ''}`;
  }

  /** A month's risings: a town against the stranger who holds it, and an unruly town for itself. */
  private risings(day: number): void {
    const mo = Math.floor(day / 30);
    for (const [id, h] of Object.entries(this.d.held)) {
      const m = this.node(id), gone = !!this.d.gone[h.was];
      if (!m || day - h.since / DAY < W.UNEASY_D || this.s.realms.kind(h.realm, h.was) === 'war' || this.rnd(`rise#${id}#${mo}`) >= (gone ? W.RISING.gone : W.RISING.held)) continue;
      const by = h.realm;
      if (gone) {
        delete this.d.gone[h.was];
        const r = this.s.realms.realm(h.was);
        if (r) delete r.gone;
      }
      this.hold(m, h.was, day);
      this.tell(day, m, gone ? `${m.name} has risen, and driven out the men of ${this.name(by)}. ${cap(this.name(h.was))} is proclaimed again in its market place.` : `${m.name} has risen against ${this.name(by)}, and opened its gates to ${this.name(h.was)} again.`, true);
      if (!this.townsOf(by).length) this.ends(by, h.was, day, m);
      else this.s.realms.war(by, h.was, `the rising of ${m.name}`);
    }
    for (const r of [...(this.s.realms.info?.realms ?? [])]) {
      const towns = this.townsOf(r.id);
      if (r.gone || towns.length < 5 || (r.rebels?.unrest ?? 0) < W.UNRULY || this.rnd(`break#${r.id}#${mo}`) >= W.BREAK_MONTH * 5) continue;
      // Its town furthest from the seat, of those of some size.
      const m = [...towns].sort((a, b) => kmBetween(b.lon, b.lat, r.lon, r.lat) - kmBetween(a.lon, a.lat, r.lon, r.lat)).slice(0, 5).sort((a, b) => b.pop - a.pop)[0];
      const b = { id: BORN + this.d.born.length, from: r.id, name: `the Free Commons of ${m.name}`, town: m.id };
      if (this.nodes.some((x) => x.realm === b.id) || !this.make(b)) continue;
      this.d.born.push(b);
      this.hold(m, b.id, day);
      this.tell(day, m, `${cap(r.rebels!.name)} have taken ${m.name} and hanged its reeve. They call it ${b.name}, and own no lord. ${cap(this.name(r.id))} is sending an army.`, true);
      this.s.realms.war(r.id, b.id, `the war of ${m.name}`);
    }
  }

  // ---- What is heard and seen of it ---------------------------------------------------------------------

  private km(lon: number, lat: number): number {
    const [x, y] = this.s.travel.party();
    return kmBetween(x, y, lon, lat);
  }
  /** Told of: as it happens where it is near (`great`: anywhere in the realm), and talked of after. */
  private tell(day: number, m: MarketNode, text: string, great = false): void {
    this.d.news.push({ t: day * DAY, text, lon: m.lon, lat: m.lat });
    const here = this.s.realms.hereRealm();
    if (this.km(m.lon, m.lat) < TOLD_KM || (great && here >= 0 && (m.realm === here || this.d.held[m.id]?.was === here))) this.s.game.say(`Word comes: ${text}`);
  }
  /** The news of the wars about, latest first, for talk. */
  news(lon: number, lat: number): string[] {
    const now = this.s.game.time;
    return this.d.news.filter((n) => now - n.t < NEWS_D * DAY && kmBetween(lon, lat, n.lon, n.lat) < WORD_KM).reverse().slice(0, 4).map((n) => n.text);
  }
  /** Where an army is now. */
  where(a: Army): { lon: number; lat: number } {
    const m = this.node(a.at)!, to = a.to ? this.node(a.to.id) : undefined;
    if (!a.to || !to) return { lon: m.lon, lat: m.lat };
    const f = Math.max(0, Math.min(1, (this.s.game.time - a.to.left) / Math.max(1, a.to.arrives - a.to.left)));
    return { lon: m.lon + (to.lon - m.lon) * f, lat: m.lat + (to.lat - m.lat) * f };
  }
  /** The towns with an army before them. */
  beset(): MarketNode[] {
    return [...this.before.keys()].map((id) => this.node(id)).filter((m): m is MarketNode => !!m);
  }
  /** Where an army fights: beyond its camp, in the open; or under the wall it has before it. */
  fieldOf(a: Army, wall: boolean): { lon: number; lat: number } {
    const c = this.camp(a) ?? this.where(a), m = this.node(a.at)!, d = Math.max(0.05, kmBetween(m.lon, m.lat, c.lon, c.lat)), f = wall ? Math.min(1, (linesKm(m.pop) * 0.85) / d) : 1 + 0.25 / d;
    return { lon: m.lon + (c.lon - m.lon) * f, lat: m.lat + (c.lat - m.lat) * f };
  }
  by(id: string): Army | undefined {
    return this.d.armies.find((a) => a.id === id);
  }
  /**
   * Where an army's camp is: outside the walls of the town it is at, by one of its roads; or where it has halted for the day, on the
   * march (at sea, nowhere). Its key changes when it is pitched anew.
   */
  camp(a: Army): { lon: number; lat: number; key: string } | null {
    const m = this.node(a.at), day = Math.floor(this.s.game.time / DAY);
    if (!m) return null;
    const by = (x: MarketNode, km: number): { lon: number; lat: number } => {
      const d = Math.max(0.1, kmBetween(m.lon, m.lat, x.lon, x.lat)), f = Math.min(0.5, km / d);
      return { lon: m.lon + (x.lon - m.lon) * f, lat: m.lat + (x.lat - m.lat) * f };
    };
    const out = 0.7 + Math.sqrt(m.pop) / 110, to = a.to && this.node(a.to.id);
    if (a.to && to) {
      const i = this.s.markets.indexOf(to.id);
      if (m.nb.some(([j, , sea]) => j === i && sea)) return null;
      const d = Math.max(0.1, kmBetween(m.lon, m.lat, to.lon, to.lat)), f = (day * DAY - a.to.left) / Math.max(1, a.to.arrives - a.to.left);
      const km = Math.min(Math.max(out, d * f), Math.max(out, d - 0.7 - Math.sqrt(to.pop) / 110)), g = Math.min(1, km / d);
      return { lon: m.lon + (to.lon - m.lon) * g, lat: m.lat + (to.lat - m.lat) * g, key: `${m.id}>${to.id}:${day}` };
    }
    const roads = m.nb.filter(([j, , sea]) => !sea && this.nodes[j]), r = roads[hashString(`${a.id}#${m.id}#camp`) % Math.max(1, roads.length)], at = r ? by(this.nodes[r[0]], out) : { lon: m.lon, lat: m.lat - out / 110.5 };
    return { ...at, key: `${m.id}${a.siege ? '!' : ''}` };
  }
  /** How long an army has sat before a town. */
  private sat(a: Army): string {
    const d = Math.floor((this.s.game.time - a.siege!.since) / DAY);
    return d < 2 ? 'newly come' : `these ${d} days`;
  }
  /** What an army is at, in a few words. */
  doing(a: Army): string {
    const m = this.node(a.at)!;
    return a.siege ? `besieging ${m.name}, ${this.sat(a)}` : a.to ? `${a.home ? 'falling back' : 'marching'} to ${this.node(a.to.id)?.name ?? 'the next town'}` : `lying at ${m.name}`;
  }
  /** An army within so far of the wanderer, the nearest. */
  near(km: number): Army | null {
    let best: Army | null = null, bd = km;
    for (const a of this.d.armies) {
      const at = this.where(a), d = this.km(at.lon, at.lat);
      if (d < bd) [best, bd] = [a, d];
    }
    return best;
  }
  private seen(): Army[] {
    return this.d.armies.filter((a) => {
      const at = this.where(a);
      return this.km(at.lon, at.lat) < (a.siege ? SIEGE_KM : SEEN_KM);
    });
  }
  private strength(a: Army): string {
    return `some ${(Math.max(1, Math.round(a.men / 100)) * 100).toLocaleString()} men`;
  }
  private pitched(a: Army): { lon: number; lat: number } {
    const { lon, lat } = this.camp(a) ?? this.where(a);
    return { lon, lat };
  }
  /** The armies about, for the travel map. */
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    return this.seen().map((a) => ({ id: `army:${a.id}`, name: `An army of ${this.name(a.realm)}`, note: `${this.strength(a)} under ${a.by}, ${this.doing(a)}`, ...this.pitched(a) }));
  }
  /** The wars of the realm the wanderer is in, for the journal. */
  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    if (!this.applied) return [];
    const here = this.s.realms.hereRealm(), now = this.s.game.time, months = (w: WarState) => Math.max(1, Math.round((now - w.since) / (30 * DAY)));
    return this.s.realms.wars.filter((w) => w.a.includes(here) || w.d.includes(here)).map((w) => {
      const taken = (side: number[], other: number[]) => Object.entries(this.d.held).filter(([, h]) => side.includes(h.realm) && other.includes(h.was) && h.since > w.since - DAY).map(([id]) => this.node(id)?.name ?? id);
      const sides = [...w.a, ...w.d], a = taken(w.a, w.d), d = taken(w.d, w.a), about = this.seen().filter((x) => sides.includes(x.realm));
      return {
        id: w.id, name: cap(w.name), who: months(w) > 24 ? `${Math.round(months(w) / 12)} years of it` : months(w) === 1 ? 'a month of it' : `${months(w)} months of it`,
        word: `${cap(listAnd(w.a.map((x) => this.name(x))))} against ${listAnd(w.d.map((x) => this.name(x)))}.`,
        lines: [
          ...(a.length ? [`Taken by ${this.name(w.a[0])} and its friends: ${listAnd(a)}.`] : []), ...(d.length ? [`Taken by ${this.name(w.d[0])} and its friends: ${listAnd(d)}.`] : []),
          ...about.map((x) => `${x.by}, for ${this.name(x.realm)}: ${this.strength(x)}, ${this.doing(x)}.`),
          ...(a.length || d.length ? [] : ['No town has changed hands in it yet.']),
        ],
      };
    });
  }
  /** What the wars have done to a town, for one who comes to it, and for its notice board. */
  account(id: string): string[] {
    const m = this.node(id), h = this.d.held[id], a = this.before.get(id), sacked = this.d.sacked[id], now = this.s.game.time, out: string[] = [];
    if (!m || m.id !== id) return out;
    if (a) out.push(`An army of ${this.name(a.realm)} lies before the walls: ${this.strength(a)}, ${this.sat(a)}. Bread is counted out by the slice.`);
    if (sacked !== undefined && now - sacked < W.SACK_D * DAY) out.push(`It was sacked ${this.ago(sacked)}. Whole streets stand burnt, and many who lived here have gone.`);
    if (h) out.push(`${cap(this.name(h.realm))} took it ${this.ago(h.since)}; before that it was ${this.name(h.was)}'s${this.d.gone[h.was] ? ', which is no more' : ''}.`);
    return out;
  }
  private ago(t: number): string {
    const d = Math.max(0, (this.s.game.time - t) / DAY);
    return d < 14 ? 'a few days ago' : d < 60 ? 'some weeks ago' : d < 700 ? `${Math.round(d / 30)} months ago` : `${Math.round(d / 365)} years ago`;
  }

  // ---- What it does to the rest -------------------------------------------------------------------------

  /** What it does to a town's market (game/economy/markets.ts). */
  marketHit(m: MarketNode): { food: number; arms: number; cond: number; why: string } | null {
    const sacked = this.d.sacked[m.id], age = sacked === undefined ? 1 : (this.s.game.time - sacked) / (W.SACK_D * DAY);
    if (this.before.has(m.id)) return { food: 2.5, arms: 1.6, cond: -35, why: 'the siege' };
    if (age < 1) return { food: 1 + 0.4 * (1 - age), arms: 1.1, cond: Math.round(-40 * (1 - age)), why: 'the sack of the town' };
    const h = this.d.held[m.id];
    return h && this.s.game.time - h.since < W.UNEASY_D * DAY ? { food: 1.1, arms: 1.2, cond: -10, why: 'its new masters' } : null;
  }
  /** The army before a town, by the town's id. */
  besieger(id: string): Army | undefined {
    return this.before.get(id);
  }
  besets(m: MarketNode): boolean {
    return this.before.has(m.id);
  }
  /** Whose a place is now, if it has changed hands: a town's own, or by the nearest town a village's (game/law/reputation.ts). */
  realmNow(id: string, seed: { id: string; name: string } | undefined): { id: string; name: string } | undefined {
    if (!seed || !this.applied) return seed;
    const h = this.d.held[id] ?? (this.node(id) ? undefined : this.d.held[this.s.markets.nearestTown(...this.s.travel.party())?.id ?? '']);
    return h && seed.id === `k${h.was}` ? { id: `k${h.realm}`, name: this.name(h.realm) } : seed;
  }

  // ---- For trying it out (game/testing.ts) ----------------------------------------------------------------

  /** Here: the nearest town, and the realms about it to be at war with. */
  trial(what: string): string {
    if (!this.apply()) return 'The realms are still being reckoned.';
    const m = this.s.markets.nearestTown(...this.s.travel.party()), t = this.s.game.time, day = Math.floor(t / DAY);
    if (!m || m.realm < 0) return 'No realm has this country.';
    let foe = this.s.realms.enemies(m.realm).find((x) => this.townsOf(x).length);
    if (foe === undefined) {
      const b = this.s.realms.realm(m.realm)?.nb.find((x) => this.townsOf(x).length && !this.s.realms.realm(x)?.gone);
      if (b === undefined) return 'It has no neighbour to be at war with.';
      this.s.realms.war(b, m.realm);
      foe = b;
      if (what === 'war') return `${cap(this.name(b))} has gone to war with ${this.name(m.realm)}.`;
    }
    if (what === 'war') return `It is at war already, with ${this.name(foe)}.`;
    this.muster(day);
    let a = this.before.get(m.id);
    if (!a) {
      a = this.d.armies.find((x) => x.realm === foe);
      if (!a) this.d.armies.push(a = { id: `a${++this.d.n}`, realm: foe, by: 'Captain Orm', men: 3000, full: 3000, food: 40, spirit: 70, at: m.id });
      if (a.siege) this.rise(a);
      delete a.to;
      delete a.home;
      const g = W.garrisonOf(m.pop, m.tier);
      Object.assign(a, { at: m.id, men: Math.max(a.men, g * 3), food: 40, spirit: 70, siege: { since: t, garrison: g, stores: 60 } });
      this.sieges();
      (this.d.raids[m.id] ??= []).push({ t, by: foe });
      this.onRaid(m);
      this.s.markets.stir();
    }
    if (what === 'siege') return `${cap(this.strength(a))} of ${this.name(foe)} are before ${m.name}.`;
    this.falls(a, m, day, what === 'sack', 'stormed');
    return `${m.name} has fallen.`;
  }

  export(): CampaignsData {
    return { ...this.d };
  }
  import(d: CampaignsData | undefined): void {
    this.d = d ? { ...NONE(), ...d } : NONE();
    this.applied = false;
    this.before.clear();
  }
}
