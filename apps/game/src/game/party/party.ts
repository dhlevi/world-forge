/**
 * The party (docs/design/party.md, P1): the companions who travel with the wanderer.
 *
 * - **Hired** at the halls of the adventurers and the warriors, at inns and markets, by the week, for a wage, a share
 *   of what the company makes, or half of the one and the other; or **asked**, friends and kin, who come for their keep.
 * - **They are people of the world,** each kept as they are (their wounds, what they carry) while they are of the
 *   party, near or far: on the local map they follow, or wait where they are told; on the road they go along.
 * - **In a fight** they act for themselves under the wanderer's orders (game/party/party-fight.ts).
 * - **Pay** falls due each week from the purse; what is owed is remembered.  A share is of what the company has
 *   gained since the last reckoning, wages paid: coin, and goods at what a trader would give. It can be paid in either.
 * - **Leaving:** when their time is up, or their pay too long owed, they go at the next settlement and not before.
 *
 * Proposed numbers, to tune in play (rules/party.ts).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { Actor, type ActorData } from '../../actors/actor';
import { moneyText, Skills } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { isCoin } from '../../actors/items/coin';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, itemValue, makeItem, type Item } from '../../actors/items/item';
import {
  askable, CONTRACT_DAYS, DEBT_DAYS, GOODS_SHARE, hiresAt, IN_HAND, LATE_GRUMBLE, LATE_LEAVE, leads, mostFor, owedBy, PAY_DAYS, QUIVER, shares, SORTS, WAIT_DAYS, wageBase, wageOn, whyNotCome,
  type HireSort, type Order, type Sort, type Terms,
} from '../../rules/party';
import type { Value, Values } from '../../rules/values';
import { cap, cheb, DAY } from '../../util';
import { lookFor } from '../../worker/people';
import type { PlacedPerson, SiteInfo, SitePlace } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { keepUp, type Follower } from './following';
import { PartyArts } from './party-arts';
import { PartyCause } from './party-cause';
import { PartyFate } from './party-fate';
import { PartyFight } from './party-fight';
import { PartyGear } from './party-gear';
import { PartyKeep } from './party-keep';
import { PartyMind, type Base, type Former, type MindSave } from './party-mind';
import { NATURES } from '../../rules/party-mind';
import type { PlaySession } from '../session';

/** Within so many tiles of where one waits, they are on the map. */
const WAIT_NEAR = 120;

export interface Companion extends Follower {
  sort: Sort;
  terms: Terms;
  /** A day's wage as agreed (on their terms), and paid up to when. */
  wage: number;
  paidTo: number;
  /** When pay is next reckoned, and the contract runs out (none: until they part). */
  payAt: number;
  until?: number;
  since: number;
  mode: 'follow' | 'wait';
  wait?: { x: number; y: number; z: number | null; at: number };
  /** They have given notice, and why; they go at the next settlement. */
  notice?: string;
  /** Their part of what the company made, not yet paid (copper), and since when. */
  due?: number;
  dueAt?: number;
  /** The order they are under, whom to go for, and the spot they hold; one given and not yet heeded (game/party/party-fight.ts). */
  order?: Order;
  target?: string;
  hold?: { x: number; y: number; z: number | null };
  next?: { order: Order; target?: string; at: number };
  /** Fallen back, busy at a wound, or their last cry, until or at then. */
  shaken?: number;
  busy?: number;
  cried?: number;
  /** How long they have gone short of food, and what is left of their own (kcal); near home; when last stood a meal, and told sick (game/party/party-keep.ts). */
  hunger?: number;
  own?: number;
  home?: boolean;
  treated?: number;
  sickTold?: number;
  /** What is learnt of what they care for; gone sour, and told; grief; a quarrel; where they were hired; and when last asked, or sat with (days; game/party/party-mind.ts). */
  cares?: string[];
  /** How the road has changed what they hold to; when a line of theirs was last crossed; when last talked to about right and wrong, and whether it is being talked of (rules/values.ts). */
  drift?: Partial<Values>;
  line?: number;
  argued?: number;
  arguing?: boolean;
  sour?: { t: number; told?: boolean };
  grief?: { who: string; t: number; v: number };
  quarrel?: { id: string; name: string; t: number };
  from?: Base;
  confided?: number;
  sat?: number;
  asked?: number;
  pleaded?: number;
  tales?: string[];
  /** What they have asked of the wanderer, and how it stands; sworn to them for it; the quest they came to see done; when last they cast (P5). */
  wish?: { id: string; state: 'asked' | 'refused' | 'done' | 'failed'; t: number };
  hinted?: boolean;
  sworn?: boolean;
  cause?: string;
  castAt?: number;
  /** What is lent them (their uids), and what of their own is put by for it (game/party/party-gear.ts). */
  lent?: string[];
  spare?: Item[];
  /** Struck by the wanderer by mischance: how often, and when last. */
  struck?: { n: number; t: number };
  /** Said already: that their pay is late, that their time is nearly up. */
  grumbled?: boolean;
  warned?: boolean;
}

export interface PartySave {
  list: (Companion & { actor: ActorData })[];
  /** What the company had at the last reckoning of shares: coin, and goods at what a trader would give. */
  held?: number;
  /** Whether the wanderer's food is kept from them (none: it is shared). */
  unshared?: boolean;
  /** Those hired from the halls and gone, not to be found there again that week. */
  taken?: string[];
  /** How they get on, those who have parted, and the fallen (game/party/party-mind.ts). */
  mind?: MindSave;
  /** How often the wanderer has been called back from the dead; and those who have paid their debt (P5). */
  raised?: number;
  paid?: string[];
}

/** One for hire. */
export interface Recruit {
  p: PlacedPerson;
  sort: HireSort;
  skill: number;
  /** A full day's wage here. */
  wage: number;
  /** One who has travelled with the wanderer before. */
  known?: Former;
}

export class Party {
  list: Companion[] = [];
  /** Each companion as the person they are: kept while they are of the party, on the map or not. */
  private actors = new Map<string, Actor>();
  private mark: number | null = null;
  /** The party in a fight: its orders, and what each does under them. */
  readonly fight: PartyFight;
  /** Their food, nursing, watches and skills; and what they wear and wield, lent and their own. */
  readonly keep: PartyKeep;
  readonly gear: PartyGear;
  /** What they feel, care for, and think of one another; and those who have gone. */
  readonly mind: PartyMind;
  /** Those with a debt, a cause or a wish; the hedge mage's spells; and what becomes of them all when the wanderer falls (P5). */
  readonly cause: PartyCause;
  readonly arts: PartyArts;
  readonly fate: PartyFate;
  readonly paidUp = new Set<string>();
  private taken = new Set<string>();
  private halls = new Map<string, Recruit[]>();
  private lastHour = 0;

  constructor(private readonly s: PlaySession) {
    this.fight = new PartyFight(s, this);
    this.keep = new PartyKeep(s, this);
    this.gear = new PartyGear(s, this);
    this.mind = new PartyMind(s, this);
    this.cause = new PartyCause(s, this);
    this.arts = new PartyArts(s, this);
    this.fate = new PartyFate(s, this);
  }

  private get g() {
    return this.s.game;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  // ---- Who they are ---------------------------------------------------------------------------------

  of(id: string): Companion | undefined {
    return this.list.find((c) => c.p.id === id);
  }
  has(id: string): boolean {
    return !!this.of(id);
  }
  /** Their own person, for the population to use in place of one made afresh (world/population.ts, actorOf). */
  actor(id: string): Actor | undefined {
    return this.actors.get(id);
  }
  following(): Companion[] {
    return this.list.filter((c) => c.mode === 'follow');
  }
  /** Those to keep in the world: following, and those waiting near the wanderer. */
  people(): PlacedPerson[] {
    const g = this.g;
    return this.list.filter((c) => c.mode === 'follow' || (c.wait && cheb(c.wait, g.px, g.py) <= WAIT_NEAR)).map((c) => c.p);
  }

  private leadership(): number {
    return this.s.player?.get(Skills)?.effective('leadership') ?? 0;
  }
  /** The most the wanderer may have now (the world's option, and Leadership), and how many of them they lead well. */
  most(): { most: number; well: number } {
    const o = this.s.state.content.companions, l = this.leadership();
    return { most: mostFor(o, l), well: Math.min(o, leads(l)) };
  }
  full(): string | null {
    const { most } = this.most();
    return this.list.length < most ? null : most === 0 ? 'You travel alone.' : `You can lead no more than ${most} as you are (Leadership).`;
  }

  /** How one is, in a word, and as a bar (0 to 1). */
  health(c: Companion): { word: string; bar: number } {
    const h = this.actors.get(c.p.id)?.get(Health)?.summary();
    return { word: h?.word || 'Hale', bar: h?.bar ?? 1 };
  }

  // ---- For hire -------------------------------------------------------------------------------------

  /** Those for hire at a place this week, the same each time it is asked (none where there are none). */
  async recruits(site: SiteInfo, place: SitePlace): Promise<Recruit[]> {
    const at = hiresAt(place), week = Math.floor(this.g.time / (7 * DAY)), key = `${place.id}#${week}`;
    if (!at) return [];
    let list = this.halls.get(key);
    if (!list) {
      const seed = this.s.o.settings.seed, r = mulberry32(hashString(`${seed}#hire#${key}`)), ci = site.cultureIndex ?? 0;
      const n = at.n[0] + Math.floor(r() * (at.n[1] - at.n[0] + 1));
      // (One of the rarer sort besides, some weeks.)
      const odd = mulberry32(hashString(`${seed}#rare#${key}`)), rare = at.rare && odd() < at.rare.chance ? at.rare.sorts[Math.floor(odd() * at.rare.sorts.length)] : undefined, all = n + (rare ? 1 : 0);
      const names = all && this.s.world.names ? await this.s.world.names(ci, `${seed}#hire#${key}`, all).catch(() => null) : null;
      list = Array.from({ length: all }, (_, i): Recruit => {
        const sort = i === n ? rare! : at.sorts[Math.floor(r() * at.sorts.length)], d = SORTS[sort], skill = Math.round(d.skill[0] + r() * (d.skill[1] - d.skill[0]));
        const female = r() < 0.35, age = 18 + Math.floor(r() * 30), id = `hire:${key}:${i}`;
        const name = (female ? names?.female[i]?.full : names?.male[i]?.full) ?? (female ? ['Una', 'Brid', 'Hild', 'Maud', 'Sefa'] : ['Arn', 'Tam', 'Odo', 'Wat', 'Kell'])[i % 5];
        const here = { x: this.g.px, y: this.g.py, z: null };
        const p: PlacedPerson = {
          id, name, given: name.split(' ')[0], female, age, culture: ci, people: CULTURES[ci]?.people ?? 'the folk', trade: d.trade, role: 'head', traits: [...(sort === 'sellsword' || r() < 0.3 ? ['Brave'] : []), NATURES[hashString(`${id}#nature`) % NATURES.length]], skill,
          means: sort === 'sellsword' || i === n ? 'middling' : 'poor', household: `the household of ${name}`, homeId: id, homeName: site.name, ties: [], template: 'craft', day: 0,
          plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: null }], home: here, at: null, facing: 's',
          look: lookFor(seed, ci, { female, age }, 'rough', mulberry32(hashString(`${seed}#looks#${id}`))),
        };
        return { p, sort, skill, wage: 0 };
      });
      this.halls.set(key, list);
    }
    const m = this.s.markets.here(), f = m ? this.s.markets.labour(m) : 1;
    const asks = (sort: HireSort, skill: number, k = 1) => Math.max(1, Math.round(wageBase(sort, skill) * f * k));
    // Those who have travelled with the wanderer before, first: for a little less, if it was a good road.
    const back = this.mind.back(site.id, place.id, at).map((o): Recruit => ({ p: o.p, sort: o.sort as HireSort, skill: o.p.skill ?? 20, known: o, wage: asks(o.sort as HireSort, o.p.skill ?? 20, this.s.people.opinions.of(o.p.id, this.g.time) >= 25 ? 0.85 : 1) }));
    return [...back, ...list.filter((x) => !this.taken.has(x.p.id) && !this.s.people.dead.has(x.p.id)).map((x) => ({ ...x, wage: asks(x.sort, x.skill) }))];
  }

  /** Why one cannot be hired on these terms, or null. */
  whyNotHire(x: Recruit, terms: Terms): string | null {
    const full = this.full();
    if (full) return full;
    if (terms === 'share' && !SORTS[x.sort].gambles) return 'They want coin in the hand, not a share of what may come.';
    if (x.known && this.s.people.opinions.of(x.p.id, this.g.time) < -15) return `${x.p.female ? 'She remembers' : 'He remembers'} the last time, and will not.`;
    const known = this.s.reputation.knownAll();
    if (known.villainy > 40 && x.sort === 'spear') return 'They have heard of you, and want none of it.';
    return (this.inv?.money() ?? 0) < IN_HAND * wageOn(terms, x.wage) ? 'You have not the coin for the first days.' : null;
  }

  /** Hires one for so many days. Returns their answer. */
  hire(x: Recruit, terms: Terms, days: number, from?: Base): string {
    const why = this.whyNotHire(x, terms), inv = this.inv, now = this.g.time;
    if (why || !inv) return why ?? 'Not now.';
    this.reckon(false);
    const wage = wageOn(terms, x.wage), inHand = IN_HAND * wage;
    if (inHand && !inv.pay(inHand)) return 'You have not the coin for the first days.';
    // (One who has been of the company before comes as they left it.)
    const was = x.known ? this.mind.forget(x.p.id) : undefined, a = was?.actor ? Actor.fromJSON(was.actor) : this.s.people.actorOf(x.p), theirs = a.get(Inventory);
    if (theirs && !was) this.arm(theirs, x.sort);
    const body = a.get(Health);
    if (body && was && now > body.time) body.advance(Math.min(60 * DAY, now - body.time), {}, now);
    this.taken.add(x.p.id);
    this.join({ p: x.p, sort: x.sort, terms, wage, paidTo: now + IN_HAND * DAY, payAt: now + (IN_HAND + PAY_DAYS) * DAY, until: now + days * DAY, since: now, mode: 'follow', travelling: true, ...(from ? { from: { id: from.id, name: from.name, lon: from.lon, lat: from.lat, ...(from.place ? { place: from.place, placeName: from.placeName } : {}) } } : {}), ...(was?.cares ? { cares: was.cares } : {}), ...(was?.drift ? { drift: was.drift } : {}) }, a);
    this.s.player?.changed();
    if (was) return `Back again, are we? Well. I had nothing better to do.`;
    return terms === 'share' ? 'An equal share, then. Let us go and find it.' : `Done. ${inHand ? `${cap(moneyText(inHand))} in hand, and the rest by the week.` : ''}`.trim();
  }

  /** Armed as their sort is: a weapon and shield in hand, armour on (in place of what they would wear in its stead). */
  private arm(inv: Inventory, sort: HireSort): void {
    for (const h of ['right', 'left'] as const) {
      const it = inv.held(h);
      if (it) inv.drop(it.uid);
    }
    for (const id of SORTS[sort].arms) {
      const it = makeItem(id, { quality: sort === 'sellsword' ? 'common' : 'poor' }), shield = /shield/.test(id);
      if (id === 'arrows') {
        // (In a satchel, the bow in hand or slung.)
        it.qty = QUIVER;
        inv.put(makeItem('pack_small', { quality: 'poor' }), { at: 'back' });
        inv.stow(it);
      } else if (/coat|coif|mail|helm|jerkin/.test(id)) {
        if (inv.worn().some((w) => w.def === id)) continue;
        // (Under the cloak, and over the padding if they have it.)
        const cloak = inv.worn().find((w) => w.def === 'cloak'), apron = inv.worn().find((w) => w.def === 'apron');
        if (cloak) inv.drop(cloak.uid);
        if (apron) inv.drop(apron.uid);
        inv.put(it, { at: 'worn' });
        if (cloak) inv.put({ ...cloak, loc: undefined }, { at: 'worn' });
      } else if (inv.put(it, { at: 'hand', hand: shield ? 'left' : defOf(it).hands === 2 || defOf(it).ranged ? 'both' : 'right' })) inv.stow(it);
    }
  }

  /** Another in the trade goes in with the wanderer on a job, till it is done (game/events/rivals.ts). */
  ally(r: Resident, quest: string): void {
    const now = this.g.time;
    this.reckon(false);
    this.join({ p: JSON.parse(JSON.stringify(r.p)) as PlacedPerson, sort: 'cause', cause: quest, terms: 'own', wage: 0, paidTo: now, payAt: now + PAY_DAYS * DAY, since: now, mode: 'follow', movedAt: now }, r.actor);
    r.kept = 'follow';
    r.path = null;
  }

  /** One of the wanderer's own ship comes along, on her wages (game/water/crew.ts); and goes back to her, as they are now. */
  enlist(p: PlacedPerson, a: Actor): void {
    const now = this.g.time;
    this.reckon(false);
    // (Off the ship there is no post for them, but at the wanderer's side.)
    const mine: PlacedPerson = { ...(JSON.parse(JSON.stringify(p)) as PlacedPerson), day: 0, at: null, home: { x: this.g.px, y: this.g.py, z: null }, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: null }] };
    this.join({ p: mine, sort: 'crew', terms: 'own', wage: 0, paidTo: now, payAt: now + PAY_DAYS * DAY, since: now, mode: 'follow', travelling: true }, a);
  }
  release(id: string): Actor | undefined {
    const c = this.of(id), a = this.actors.get(id), r = this.s.people.person(id);
    if (!c) return undefined;
    this.gear.returnAll(c);
    this.list = this.list.filter((x) => x !== c);
    this.actors.delete(id);
    if (r) {
      r.kept = undefined;
      if (!this.s.deck.on) r.gone = true;
    }
    this.shown();
    return a;
  }

  private join(c: Companion, a: Actor): void {
    this.actors.set(c.p.id, a);
    this.list.push(c);
    this.s.people.opinions.learn(c.p.id, c.p.name, ['name', 'trade'], this.g.time);
    this.mark = this.net();
    this.shown();
  }

  // ---- In talk --------------------------------------------------------------------------------------

  /** What can be asked of one in talk (game/town/conversation.ts). */
  options(r: Resident, regard: number): { id: string; label: string; why: string | null }[] {
    const c = this.of(r.p.id);
    if (c?.arguing) return [...this.mind.argues(c), { id: 'party:enough', label: 'Never mind.', why: null }];
    if (c) return [{ id: 'party:mind', label: 'How is it with you?', why: null }, { id: 'party:cares', label: 'What matters to you?', why: null }, { id: 'party:argue', label: 'Talk to them about right and wrong. (Persuasion)', why: this.mind.whyNotArgue(c) }, ...this.cause.options(c), ...this.orders(c).map((o) => ({ ...o, id: `party:${o.id}` }))];
    if (!this.s.state.content.companions || this.s.hands.has(r.p.id) || r.kept || r.p.template === 'bandit') return [];
    // One who owes the wanderer, or has asked something of them, may come for a time for that alone.
    if (whyNotCome(r.p, regard) && r.p.age >= 16 && !whyNotCome(r.p, 100)) {
      if (this.cause.owes(r)) return [{ id: 'party:debt', label: 'You owe me something. Walk with me a while, and we are even.', why: this.full() }];
      if (this.cause.causeOf(r)) return [{ id: 'party:cause', label: 'Come and see it done with your own eyes.', why: this.full() }];
    }
    if (!askable(r.p, regard)) return [];
    return [{ id: 'party:ask', label: 'Come with me on the road.', why: whyNotCome(r.p, regard) ?? this.full() }];
  }

  /** What was asked of them in talk. Returns their answer. */
  choose(r: Resident, id: string, regard: number): string {
    const o = this.options(r, regard).find((x) => x.id === id);
    if (!o || o.why) return 'Not now.';
    if (id === 'party:mind') return this.mind.tells(this.of(r.p.id)!);
    if (id === 'party:argue' || id === 'party:enough') {
      const c = this.of(r.p.id)!;
      c.arguing = id === 'party:argue' || undefined;
      return c.arguing ? 'Go on, then.' : 'As you like.';
    }
    if (id.startsWith('party:sway:')) {
      const c = this.of(r.p.id)!, [, , value, way] = id.split(':');
      c.arguing = undefined;
      return this.mind.sway(c, value as Value, way === 'up');
    }
    if (id === 'party:cares') return this.mind.confides(this.of(r.p.id)!);
    if (/^party:(wish|vow|novow)$/.test(id)) return this.cause.choose(this.of(r.p.id)!, id);
    if (!/^party:(ask|debt|cause)$/.test(id)) return this.order(this.of(r.p.id)!, id.slice('party:'.length));
    const now = this.g.time, kin = r.p.tie === 'parent' || r.p.tie === 'sibling';
    this.reckon(false);
    const debt = id === 'party:debt' ? this.cause.owes(r) : null, cause = id === 'party:cause' ? this.cause.causeOf(r)?.id : undefined;
    this.mind.forget(r.p.id);
    this.join({ p: JSON.parse(JSON.stringify(r.p)) as PlacedPerson, sort: debt ? 'debt' : cause ? 'cause' : kin ? 'kin' : 'friend', ...(debt ? { until: now + DEBT_DAYS * DAY } : {}), ...(cause ? { cause } : {}), terms: 'own', wage: 0, paidTo: now, payAt: now + PAY_DAYS * DAY, since: now, mode: 'follow', movedAt: now }, r.actor);
    r.kept = 'follow';
    r.path = null;
    if (debt) return `${debt} ${DEBT_DAYS / 7} weeks, then. After that I owe you nothing.`;
    if (cause) return 'I would sooner see it than hear it told. Until it is done, then.';
    return kin ? 'Somebody has to look after you. Let me get my things.' : 'I have been thinking the same these many weeks. Lead on.';
  }

  /** The wanderer's own husband or wife, asked along (game/home/marriage.ts). */
  brings(r: Resident): string {
    const now = this.g.time;
    if (this.full()) return this.full()!;
    this.reckon(false);
    const was = this.mind.forget(r.p.id);
    this.join({ p: JSON.parse(JSON.stringify(r.p)) as PlacedPerson, sort: 'spouse', terms: 'own', wage: 0, paidTo: now, payAt: now + PAY_DAYS * DAY, since: now, mode: 'follow', movedAt: now, ...(was?.cares ? { cares: was.cares } : {}), ...(was?.drift ? { drift: was.drift } : {}) }, r.actor);
    r.kept = 'follow';
    r.path = null;
    return 'I thought you would never ask. I have had a bag packed since the spring.';
  }
  /** And gone home from it, whatever the wanderer thinks of it. */
  sendsHome(c: Companion, why: string): void {
    this.leave(c, why);
  }

  /** What can be asked of a companion, in talk or from the party's window (screens/party.ts). */
  orders(c: Companion): { id: string; label: string; why: string | null }[] {
    const out: { id: string; label: string; why: string | null }[] = [], now = this.g.time, money = this.inv?.money() ?? 0, local = this.s.state.mode === 'local';
    const r = this.s.people.person(c.p.id), near = local && !!r?.present && cheb(r, this.g.px, this.g.py) <= 30;
    if (c.mode === 'follow') out.push({ id: 'wait', label: 'Wait here for me.', why: !local ? 'Not on the road.' : r?.fight ? 'They are fighting.' : null });
    else out.push({ id: 'come', label: 'Come with me again.', why: near ? null : 'They are not by.' });
    const owed = this.owes(c);
    if (owed > 0) out.push({ id: 'pay', label: `Here is what I owe you. (${moneyText(owed)})`, why: money < 1 ? 'You have no coin.' : null });
    if (c.until !== undefined && c.sort in SORTS) for (const d of CONTRACT_DAYS) out.push({ id: `more:${d}`, label: `Stay on ${d} days more.`, why: c.notice ? 'They have made up their mind to go.' : c.until - now > 60 * DAY ? 'They are bound long enough already.' : null });
    if (c.quarrel) out.push({ id: 'settle', label: `Settle it between you and ${c.quarrel.name}. (Leadership)`, why: now - (c.asked ?? -1e9) < 12 * 3600 ? 'You have tried that; let it cool.' : this.has(c.quarrel.id) && local && near ? null : 'They are not both by.' });
    if (c.notice === 'sour' || c.sour?.told) out.push({ id: 'stay', label: 'Stay. I will do better by you.', why: now - (c.pleaded ?? -1e9) < 3 * DAY ? 'You have said it already. Show it.' : null });
    if (c.sort === 'crew') out.push({ id: 'aboard', label: 'Back to the ship with you.', why: this.s.ships.crew.whyNotBack(c.p.id) });
    out.push({ id: 'part', label: c.sort === 'crew' ? 'We part here, you and I and the ship.' : c.terms === 'own' ? 'Go home now; you have done enough.' : 'We part here.', why: c.mode === 'wait' && !near ? 'They are not by.' : this.danger() });
    return out;
  }

  /** Does what was asked of a companion. Returns their answer. */
  order(c: Companion, id: string): string {
    const o = this.orders(c).find((x) => x.id === id), g = this.g, r = this.s.people.person(c.p.id);
    if (!o || o.why) return o?.why ?? 'Not now.';
    if (id === 'wait') {
      const at = r?.present ? { x: r.x, y: r.y, z: r.z } : { x: g.px, y: g.py, z: g.z };
      c.mode = 'wait';
      c.wait = { ...at, at: g.time };
      c.home = this.keep.settled();
      if (r) {
        r.kept = 'wait';
        r.path = null;
      }
      this.shown();
      return `I will be here. ${WAIT_DAYS} days, no more.`;
    }
    if (id === 'come') {
      c.mode = 'follow';
      c.wait = undefined;
      c.home = undefined;
      c.movedAt = g.time;
      if (r) r.kept = 'follow';
      this.shown();
      return 'Right behind you.';
    }
    if (id === 'aboard') {
      const f = this.s.ships.crew.find(c.p.id);
      if (f) this.s.ships.crew.back(f.ship, c.p.id);
      return 'I will tell them you are still alive.';
    }
    if (id === 'settle') return this.mind.settle(c);
    if (id === 'stay') return this.mind.plead(c);
    if (id === 'pay') {
      const all = this.pay(c);
      this.s.player?.changed();
      return all ? 'That is all of it. My thanks.' : 'That is some of it, at least.';
    }
    if (id.startsWith('more:')) {
      const d = Number(id.slice('more:'.length));
      c.until = Math.max(g.time, c.until ?? g.time) + d * DAY;
      c.warned = false;
      this.shown();
      return `${d} days more. Agreed.`;
    }
    this.reckon(true, c);
    const owed = this.owes(c);
    if (owed > 0) this.s.people.opinions.add(c.p.id, c.p.name, 'sent me off unpaid', -20, g.time, 60);
    this.leave(c, 'you sent them on their way');
    return owed > 0 ? `You still owe me ${moneyText(owed)}. I will not forget it.` : 'It was a good road. Fare you well.';
  }

  // ---- Pay ------------------------------------------------------------------------------------------

  /** What one is owed now: their wage to this day, and their part of what the company has made. */
  owes(c: Companion): number {
    return owedBy(this.g.time, c.paidTo, c.wage) + (c.due ?? 0);
  }

  /** So much of what one is owed is paid, in coin or goods: their share first, then the wage. */
  private credit(c: Companion, sum: number): void {
    const share = Math.min(sum, c.due ?? 0);
    c.due = (c.due ?? 0) - share || undefined;
    if (!c.due) c.dueAt = undefined;
    if (c.wage) c.paidTo += ((sum - share) / c.wage) * DAY;
    if (this.owes(c) > 0) return;
    c.grumbled = false;
    c.notice = c.notice === 'pay' ? undefined : c.notice;
    this.s.people.opinions.add(c.p.id, c.p.name, 'paid me what I was owed', 3, this.g.time, 21);
  }

  /** Pays one what they are owed, as far as the purse goes. Returns whether that was all of it. */
  private pay(c: Companion): boolean {
    const inv = this.inv, owed = this.owes(c);
    if (owed <= 0 || !inv) return true;
    const sum = Math.min(owed, inv.money());
    if (sum <= 0 || !inv.pay(sum)) return false;
    this.credit(c, sum);
    return sum >= owed;
  }

  /** What might be handed to one in place of coin: things loose in the packs, the dearest first, at what a trader would give. */
  goods(): { item: Item; name: string; worth: number }[] {
    const inv = this.inv;
    if (!inv) return [];
    return inv.d.items.filter((i) => i.loc?.at !== 'worn' && !(i.loc?.at === 'hand' && (defOf(i).melee || defOf(i).ranged || defOf(i).id === 'torch')) && !inv.children(i.uid).length && !inv.strapped(i.uid).length && i.def !== 'key' && !isCoin(i))
      .map((item) => ({ item, name: itemName(item), worth: Math.floor(itemValue(item) * GOODS_SHARE) })).filter((x) => x.worth >= 5).sort((a, b) => b.worth - a.worth).slice(0, 12);
  }

  /** Hands one a thing in place of what they are owed. Returns their answer. */
  handOver(c: Companion, uid: string): string {
    const x = this.goods().find((y) => y.item.uid === uid), inv = this.inv, owed = this.owes(c);
    if (!x || !inv) return 'I do not see it.';
    inv.drop(uid);
    x.item.loc = undefined;
    // (What they cannot carry they sell on.)
    this.actors.get(c.p.id)?.get(Inventory)?.stow(x.item);
    this.credit(c, Math.min(owed, x.worth));
    const over = x.worth - owed;
    if (over > 0) {
      // More than was owed: a gift, and no longer the company's to share.
      this.s.people.opinions.add(c.p.id, c.p.name, 'gave me more than my due', Math.min(12, 2 + Math.floor(over / 15)), this.g.time, 45);
    }
    this.s.player?.changed();
    this.shown();
    return over > 0 ? `The ${x.name}? That is more than you owe me. I thank you.` : this.owes(c) > 0 ? `The ${x.name} will do for ${moneyText(x.worth)} of it.` : `The ${x.name}, and we are even.`;
  }

  /** What the company has, less what is owed out of it: the purse, and the goods carried (on the pack beasts too), at what a trader would give. */
  private net(): number {
    const inv = this.inv;
    if (!inv) return 0;
    const goods = [...inv.d.items, ...this.s.train.beasts.flatMap((b) => b.store.all(0, 0))].reduce((t, i) => t + (isCoin(i) ? 0 : itemValue(i)), 0) + this.gear.worth();
    return inv.money() + goods * GOODS_SHARE - this.list.reduce((t, c) => t + (c.due ?? 0), 0);
  }

  /**
   * Reckons the shares: an equal part of what the company has gained since the last time, in coin and goods, to each
   * who is owed one (the wanderer's own part among them); paid from the purse as far as it goes, the rest owed. With
   * `only`, one who is leaving; told when `tell`.
   */
  private reckon(tell: boolean, only?: Companion): void {
    const inv = this.inv, due = this.list.filter((c) => shares(c.terms));
    if (!inv || !due.length) return;
    // (An older save marked the purse alone: begin again from now.)
    if (this.mark === null) {
      this.mark = this.net();
      return;
    }
    const gain = Math.floor(this.net() - this.mark), part = Math.floor(gain / (due.length + 1));
    if (part >= 1) {
      for (const c of due) {
        c.due = (c.due ?? 0) + part;
        c.dueAt ??= this.g.time;
      }
      this.g.say(`The company has made ${moneyText(gain)}, in coin and goods: ${moneyText(part)} each to ${due.map((c) => c.p.given).join(' and ')}.`);
      for (const c of due) {
        this.s.people.opinions.add(c.p.id, c.p.name, 'shared fairly with me', 3, this.g.time, 21);
        this.mind.saw('profit', Math.min(1.5, part / 60));
        const sum = Math.min(c.due ?? 0, inv.money());
        if (sum > 0 && inv.pay(sum)) this.credit(c, sum);
      }
      const short = due.filter((c) => c.due);
      if (short.length) this.g.say(`Your purse does not stretch to it: ${short.map((c) => `${c.p.given} is owed ${moneyText(c.due!)}`).join(', ')}. Sell something, or give them goods in its place (Shift+O).`);
      this.s.player?.changed();
    } else if (tell && only) this.g.say('The company has made nothing to share since the last reckoning.');
    this.mark = this.net();
  }

  // ---- Leaving --------------------------------------------------------------------------------------

  /** Why nobody would leave the wanderer now: danger, or nowhere to go. Null in a settlement at peace. */
  danger(): string | null {
    const s = this.s;
    if (s.pursuer()) return 'Not in the middle of a fight.';
    if (s.voyages.active) return 'There is nowhere to go but the water.';
    if (s.state.mode === 'deep' || s.belowLand()) return 'Not down here.';
    if (s.state.mode === 'local' && !s.justice.settlement()) return 'Not out here: at the next settlement.';
    return s.state.mode === 'travel' && !s.hereSite() ? 'Not out here: at the next settlement.' : null;
  }

  /** One goes their own way, and is of the world again. */
  private leave(c: Companion, why: string, at?: { x: number; y: number }): void {
    this.cause.gone(c);
    this.gear.returnAll(c, at);
    if (c.sort in SORTS) c.from ??= this.s.hereSite() ? { id: this.s.hereSite()!.id, name: this.s.hereSite()!.name } : undefined;
    this.mind.parted(c, why, this.actors.get(c.p.id)?.toJSON(), at);
    this.list = this.list.filter((x) => x !== c);
    const r = this.s.people.person(c.p.id);
    if (r) {
      r.kept = undefined;
      r.gone = true;
    }
    this.actors.delete(c.p.id);
    this.shown();
  }

  // ---- As time passes -------------------------------------------------------------------------------

  tick(now: number): void {
    const s = this.s, local = s.state.mode === 'local';
    if (!this.list.length) {
      if (now - this.lastHour >= 3600) {
        this.lastHour = now;
        this.mind.hour(now);
      }
      if (this.inv) this.inv.helped = 0;
      return;
    }
    for (const c of [...this.list]) if (s.people.dead.has(c.p.id) || this.actors.get(c.p.id)?.get(Health)?.dead) this.died(c);
    // One the wanderer has turned on, or been turned on by, is no companion.
    for (const c of [...this.list]) {
      const f = s.people.person(c.p.id)?.fight;
      if (f?.foe === 'player' && f.intent !== 'bout') this.turned(c);
    }
    let n = 0;
    for (const c of this.list) {
      if (c.mode === 'wait') this.waiting(c, now, local);
      else if (!local) {
        // (On the road an order given in a fight is done with.)
        c.travelling = true;
        c.order = c.target = c.hold = c.next = c.shaken = undefined;
      } else if (c.hold && !c.travelling) this.holding(c);
      // (Strung out a little, so that five do not crowd one's heels.)
      else if (!this.fight.guarding(c)) keepUp(s, c, 1 + Math.floor(n++ / 2));
    }
    if (local) this.fight.run(now);
    this.mind.turn();
    if (this.inv) this.inv.helped = this.following().reduce((t, c) => t + (c.sort in SORTS ? SORTS[c.sort as HireSort].carries : 5), 0);
    if (now - this.lastHour >= 3600) {
      const h = this.lastHour ? Math.min(24, (now - this.lastHour) / 3600) : 1;
      this.lastHour = now;
      // (Their wounds mend, or worsen, by the hour, near or far; in a fight, world/strife.ts sees to it.)
      for (const c of this.list) {
        const b = this.actors.get(c.p.id)?.get(Health);
        if (b && now > b.time) b.advance(now - b.time, {}, now);
      }
      if (this.following().length) s.player?.get(Skills)?.practise('leadership', 0.04 * h * Math.min(3, this.following().length), now);
      this.keep.hour(h, now);
      this.mind.hour(now);
      this.cause.hour(now);
      this.dues(now);
    }
    this.shown();
  }

  /** Pay and contracts, looked at each hour. */
  private dues(now: number): void {
    const g = this.g;
    if (this.list.some((c) => shares(c.terms) && now >= c.payAt)) this.reckon(true);
    let paid = 0;
    const whom: string[] = [];
    for (const c of [...this.list]) {
      if (now >= c.payAt) {
        while (c.payAt <= now) c.payAt += PAY_DAYS * DAY;
        const owed = this.owes(c);
        if (owed > 0 && this.pay(c)) {
          paid += owed;
          whom.push(c.p.given);
        }
      }
      // Late: as soon as there is coin again it is paid.
      const late = Math.max(c.wage ? (now - c.paidTo) / DAY - PAY_DAYS : 0, c.due && c.dueAt !== undefined ? (now - c.dueAt) / DAY : 0);
      if (late > 0 && (this.inv?.money() ?? 0) > this.owes(c)) this.pay(c);
      else if (late >= LATE_LEAVE && c.notice !== 'pay') {
        c.notice = 'pay';
        g.say(`${c.p.given} has had enough of promises, and will leave you at the next settlement unless ${c.p.female ? 'she' : 'he'} is paid.`);
      } else if (late >= LATE_GRUMBLE && !c.grumbled) {
        c.grumbled = true;
        this.s.people.opinions.add(c.p.id, c.p.name, 'was slow to pay me', -6, now, 30);
        g.say(`${c.p.given}: "My pay is late. I have not forgotten it."`);
      }
      if (c.until !== undefined && c.sort in SORTS && !c.warned && c.until - now < 2 * DAY) {
        c.warned = true;
        g.say(`${c.p.given}'s time with you is nearly up. (Talk, or Shift+O, to keep ${c.p.female ? 'her' : 'him'} on.)`);
      }
      // An archer in a settlement buys arrows.
      if (c.sort === 'archer' && this.s.hereSite()) {
        const theirs = this.actors.get(c.p.id)?.get(Inventory), have = theirs?.d.items.filter((i) => i.def === 'arrows').reduce((t, i) => t + i.qty, 0) ?? QUIVER;
        if (theirs && have < QUIVER / 2) theirs.stow(makeItem('arrows', { qty: QUIVER - have }));
      }
      const over = c.until !== undefined && now >= c.until;
      // (Come for a debt or a cause, and grown fond of the road: they stay, a friend.)
      if (over && !c.notice && !(c.sort in SORTS) && this.s.people.opinions.of(c.p.id, now) >= 40) {
        if (c.sort === 'debt') this.paidUp.add(c.p.id);
        c.sort = 'friend';
        c.until = c.cause = undefined;
        g.say(`${c.p.given}: "I said I would go home after this. I find I do not want to. I will stay, if you will have me."`);
        continue;
      }
      if ((over || c.notice) && c.mode === 'follow' && !this.danger()) {
        if (shares(c.terms)) this.reckon(false, c);
        const all = this.pay(c);
        g.say(over && !c.notice ? `${c.p.given}'s time is up: ${c.p.female ? 'she' : 'he'} takes ${c.p.female ? 'her' : 'his'} leave of you here${all ? '' : ', still unpaid'}.` : `${c.p.given} leaves you here${all ? '' : ', still unpaid'}, and does not look back.`);
        if (!all) this.s.people.opinions.add(c.p.id, c.p.name, 'never paid me', -30, now, 90);
        this.leave(c, c.notice === 'pay' ? 'unpaid' : c.notice === 'hunger' ? 'hungry' : c.notice === 'sour' ? 'soured on you' : 'their time was up');
      }
    }
    if (whom.length || this.list.some((c) => c.payAt - now > (PAY_DAYS - 0.1) * DAY)) {
      if (this.keep.spent >= 4) g.say(`The keep of your friends has come to ${moneyText(this.keep.spent)} this week.`);
      this.keep.spent = 0;
    }
    if (paid) {
      this.s.player?.changed();
      g.say(`You pay ${whom.join(' and ')} for the week: ${moneyText(paid)}.`);
    }
  }

  private waiting(c: Companion, now: number, local: boolean): void {
    const g = this.g, w = c.wait;
    if (!w) return;
    if (now - w.at > WAIT_DAYS * DAY) {
      g.say(`${c.p.given} waited ${WAIT_DAYS} days for you, and has gone ${c.terms === 'own' ? 'home' : 'to find other work'}.`);
      this.s.people.opinions.add(c.p.id, c.p.name, 'left me waiting', -10, now, 30);
      this.leave(c, 'tired of waiting for you', w);
      return;
    }
    if (!local || cheb(w, g.px, g.py) > WAIT_NEAR) return;
    let r = this.s.people.person(c.p.id);
    if (!r?.present) r = this.s.people.bring({ ...c.p, at: { x: w.x, y: w.y, z: w.z } }, g, w, 0, 1, () => g.dice.random()) ?? undefined;
    if (r && !r.fight && !r.plight) r.kept = 'wait';
  }

  /** Told to hold: they keep to their spot, back to it when a fight has drawn them off. */
  private holding(c: Companion): void {
    const r = this.s.people.person(c.p.id), h = c.hold!;
    if (!r?.present || r.z !== this.g.z || cheb(h, this.g.px, this.g.py) > 40) {
      c.hold = c.order = undefined;
      return;
    }
    r.kept = 'wait';
    if (!r.fight && !r.plight && (r.x !== h.x || r.y !== h.y)) this.s.people.chase(r, this.g, h);
    c.movedAt = this.g.time;
  }

  /** The wanderer walks into one of their own: they change places (but not with one fighting, fallen, or told to hold). */
  swap(x: number, y: number, z: number | null): boolean {
    const g = this.g, r = this.s.people.at(x, y, z), c = r && this.of(r.p.id);
    if (!r || !c || r.fight || r.plight || c.mode !== 'follow' || c.hold || !g.map.passableAt(x, y, z)) return false;
    this.s.people.shoved(r, { x: g.px, y: g.py, z: g.z });
    return true;
  }

  /**
   * One of the company harmed by the wanderer without meaning it (a blow gone wide, fire, a flask): they let it pass,
   * and think the less of it; again and again within the hour, and they do not. Returns whether it was one, and let pass.
   */
  mishap(r: Resident): boolean {
    const c = this.of(r.p.id), now = this.g.time;
    if (!c) return false;
    c.struck = c.struck && now - c.struck.t < 3600 ? { n: c.struck.n + (now - c.struck.t > 2 ? 1 : 0), t: now } : { n: 1, t: now };
    this.s.people.opinions.add(c.p.id, c.p.name, 'was careless of my life', -6, now, 21);
    if (c.struck.n >= 4) return false;
    this.s.people.onBubble(r, c.struck.n > 1 ? 'Again? Have a care!' : 'Mind where you strike!');
    return true;
  }

  /** One of the company struck on purpose: they are so no more. */
  betrayed(r: Resident): void {
    const c = this.of(r.p.id);
    if (!c) return;
    this.s.people.opinions.add(c.p.id, c.p.name, 'turned on me', -60, this.g.time, 180);
    this.turned(c);
  }

  private turned(c: Companion): void {
    this.list = this.list.filter((x) => x !== c);
    this.actors.delete(c.p.id);
    const r = this.s.people.person(c.p.id);
    if (r) r.kept = undefined;
    for (const o of this.list) this.s.people.opinions.add(o.p.id, o.p.name, `fell out with ${c.p.given}`, this.mind.bond(o, c) >= 30 ? -30 : -8, this.g.time, 45);
    this.g.say(`${c.p.given} is no companion of yours any more.`, undefined, 'hurt');
    this.shown();
  }

  /** One who will not be by for what was done: gone on the spot, unless it would be leaving the wanderer in danger; then at the next settlement. Whether they have gone. */
  walksOut(c: Companion, why: string): boolean {
    if (this.danger()) {
      c.notice = 'line';
      return false;
    }
    this.leave(c, why);
    return true;
  }

  /** One who ran when the wanderer fell, or died there (game/party/party-fate.ts, which tells of it). */
  ranOff(c: Companion): void {
    this.leave(c, 'ran when you fell');
  }
  fell(c: Companion): void {
    this.died(c, true);
  }

  private died(c: Companion, quiet = false): void {
    if (!this.list.includes(c)) return;
    this.list = this.list.filter((x) => x !== c);
    this.cause.gone(c);
    this.mind.lost(c);
    this.s.people.dead.add(c.p.id);
    this.actors.delete(c.p.id);
    if (!quiet) this.g.say(`${c.p.name} is dead. ${c.p.female ? 'She' : 'He'} was with you ${Math.max(1, Math.round((this.g.time - c.since) / DAY))} days.`, undefined, 'hurt');
    this.shown();
  }

  /** The party as the side of the map shows it. */
  private shown(): void {
    const next = this.list.map((c) => ({ id: c.p.id, name: c.p.given, ...this.health(c), waits: c.mode === 'wait', doing: this.fight.doing(c) }));
    if (JSON.stringify(next) !== JSON.stringify(this.s.state.party)) this.s.state.party = next;
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): PartySave | undefined {
    const mind = this.mind.export();
    if (!this.list.length && !this.taken.size && !Object.keys(mind).length && !this.fate.raised && !this.paidUp.size) return undefined;
    return {
      list: this.list.map((c) => ({ ...c, p: { ...c.p }, actor: this.actors.get(c.p.id)!.toJSON() })),
      ...(Object.keys(mind).length ? { mind } : {}), ...(this.keep.share ? {} : { unshared: true }), ...(this.mark !== null ? { held: Math.round(this.mark) } : {}), ...(this.fate.raised ? { raised: this.fate.raised } : {}), ...(this.paidUp.size ? { paid: [...this.paidUp].slice(-60) } : {}), ...(this.taken.size ? { taken: [...this.taken].slice(-60) } : {}),
    };
  }

  import(d: PartySave | undefined): void {
    this.actors.clear();
    this.list = (d?.list ?? []).map(({ actor, ...c }) => {
      this.actors.set(c.p.id, Actor.fromJSON(actor));
      return { ...c, p: { ...c.p }, ...(c.mode === 'follow' ? { travelling: true } : {}) };
    });
    this.mind.import(d?.mind);
    this.keep.share = !d?.unshared;
    this.mark = d?.held ?? null;
    this.taken = new Set(d?.taken ?? []);
    this.fate.raised = d?.raised ?? 0;
    this.paidUp.clear();
    for (const id of d?.paid ?? []) this.paidUp.add(id);
    this.shown();
  }
}
