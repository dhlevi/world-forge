/**
 * The crew of a ship of the wanderer's own (docs/design/water.md, W6d).
 *
 * - **For hire** at a port's docks, the same faces all the week: sailors, and now and then someone for a post. Each is a person
 *   of the world, with a name, a skill and a wage, and stays with the ship till they are paid off, desert or die.
 * - **Posts** (rules/crew.ts): what the mate, the helmsman and the rest do for her. One of the wanderer's company who knows the
 *   craft stands in for a post nobody holds, and all of them count as hands.
 * - **Kept:** paid whenever she is in port, as far as the purse goes; fed at sea from her stores, which take room in the hold.
 * - **Humour:** each has their own, moved every day by food, pay, work and company, and by what happens. Low, they grumble; lower,
 *   they leave at the next port; and at sea, enough of them, they mutiny.
 * - **Ashore:** any of them may come with the wanderer, as one of the company (game/party.ts, sort `crew`), and goes back to
 *   their post when the wanderer goes aboard.
 *
 * A crew left with her lives on without the wanderer: in harbour on their wages, till they have waited too long for them; at anchor
 * on her stores, till they have had enough, and take her in to the nearest port.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { Actor, type ActorData } from '../../actors/actor';
import { check, DC } from '../../actors/checks';
import { moneyText, Skills } from '../../actors/components/index';
import { skillWord } from '../../actors/data/skills';
import { FISH } from '../../actors/data/fish';
import { Health } from '../../actors/health';
import { fishIds } from '../../actors/items/defs';
import { ownWeight } from '../../actors/items/item';
import { Inventory } from '../../actors/items/inventory';
import { background } from '../../app/errors';
import {
  ANCHOR_EATS, ANGRY, BUNKS, cookSaves, crewWay, DAY_MOOD, DEMANDS, DESERT_CHANCE, DESERTS, DRIFTS, DRINK, DRINK_EVERY, GRIPES, GRUMBLES, FISH_DAYS, HAPPENS, healsBy, leastFor, LINES_KG, LONG_DAYS, mateHolds, MOOD_START, MUTINY, MUTINY_CHANCE, patchDay, PATCH_TO, POST_ORDER, POSTS,
  PRAISE, PURSE_DAYS, PURSE_EVERY, RAISED_DAY, RAISED_MOOD, RAISED_MOST, raisedTo, RATION_COPPER, RATIONS_LOT, SHORT_DAYS, STANDS_IN, STARVE_CHANCE, STARVES, stormHarm, TRUCE, wageFor, WANTS, type Cause, type Post,
} from '../../rules/crew';
import { HULLS, ROW_KM } from '../../rules/own-ship';
import { NATURES } from '../../rules/party-mind';
import { careFor } from '../../rules/treatment';
import { cap, kmBetween, listAnd } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import type { PlaySession } from '../session';
import type { OwnShip, Ships } from './ships';
import type { SeaEvent } from './voyages';

const DAY = 86400;
/** Fish as caught, or cleaned (not guts, nor a spear). */
const FISHES = new RegExp(`^(${FISH.flatMap((f) => [fishIds(f.id).raw, fishIds(f.id).gutted]).join('|')})$`);

export interface Hand {
  p: PlacedPerson;
  post: Post;
  /** How good they are at it. */
  n: number;
  wage: number;
  paidTo: number;
  mood: number;
  since: number;
  /** Laid up till then. */
  hurt?: number;
  /** With the wanderer, as one of the company. */
  ashore?: boolean;
  /** Leaves at the next port, whatever is done. */
  quits?: boolean;
  /** Signed on in a haven, or out of a pirate: has no quarrel with what is done at sea. */
  rogue?: boolean;
  /** Raised from before the mast to the post they hold, and learning it. */
  raised?: boolean;
  /** Has been in the company: kept as they are. */
  been?: boolean;
  actor?: ActorData;
}
export interface CrewData {
  list: Hand[];
  /** The last day reckoned; since when at sea; days with nothing to eat. */
  day: number;
  sea?: number;
  hungry?: number;
  /** In port, and not all paid. */
  short?: boolean;
  /** When last stood a night ashore, given a purse, heard grumbling; and no mutiny till then. */
  drunk?: number;
  purse?: number;
  told?: number;
  truce?: number;
}
/** Who does a post's work, how well, and whether they only stand in for it. */
export interface Doer {
  n: number;
  who: string;
  stands: boolean;
}

export class Crew {
  private offers = new Map<string, Hand[]>();
  /** Hired, and so not to be found on the quay again that week. */
  private taken = new Set<string>();
  /** Those seen on deck, as they are (their wounds, what they carry). */
  private actors = new Map<string, Actor>();
  /** The ship they have taken from the wanderer (her id), till it is told (game/water/ships.ts, `founder`). */
  adrift: string | null = null;

  constructor(private readonly s: PlaySession, private readonly ships: Ships) {}

  private get g() {
    return this.s.game;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  // ---- Who there is ---------------------------------------------------------------------------------

  list(ship: OwnShip): Hand[] {
    return (ship.crew?.list ?? []).filter((h) => !this.s.people.dead.has(h.p.id));
  }
  /** Those aboard her. */
  aboard(ship: OwnShip): Hand[] {
    return this.list(ship).filter((h) => !h.ashore);
  }
  fit(ship: OwnShip): Hand[] {
    return this.aboard(ship).filter((h) => (h.hurt ?? 0) <= this.g.time);
  }
  find(id: string): { ship: OwnShip; h: Hand } | undefined {
    for (const ship of this.ships.own) {
      const h = ship.crew?.list.find((x) => x.p.id === id);
      if (h) return { ship, h };
    }
    return undefined;
  }
  private get company() {
    return this.s.company.following();
  }
  private here(ship: OwnShip): boolean {
    return this.ships.aboard() === ship;
  }
  /** Who does a post's work: whoever holds it, or one of the company who does it better; null if nobody. */
  best(ship: OwnShip, post: Post): Doer | null {
    let out: Doer | null = null;
    for (const h of this.fit(ship)) if (h.post === post && h.n > (out?.n ?? 0)) out = { n: h.n, who: h.p.given, stands: false };
    if (post !== 'hand' && this.here(ship)) for (const c of this.company) {
      const n = Math.round(this.s.company.keep.skill(c, POSTS[post].skill) * STANDS_IN);
      if (n >= 15 && n > (out?.n ?? 0)) out = { n, who: c.p.given, stands: true };
    }
    return out;
  }
  private n(ship: OwnShip, post: Post): number {
    return this.best(ship, post)?.n ?? 0;
  }
  /** Hands to work her: the crew on their feet, and the company. */
  hands(ship: OwnShip): number {
    return this.fit(ship).length + (this.here(ship) ? this.company.length : 0);
  }
  manned(ship: OwnShip): number {
    return Math.min(1, this.hands(ship) / WANTS[ship.hull]);
  }
  way(ship: OwnShip): number {
    return crewWay(this.manned(ship), this.n(ship, 'helm'));
  }
  mood(ship: OwnShip): number {
    const l = this.aboard(ship);
    return l.length ? l.reduce((t, h) => t + h.mood, 0) / l.length : MOOD_START;
  }
  /** Why she will not put to sea, or null. */
  whyNotSail(ship: OwnShip): string | null {
    if (this.hands(ship) < leastFor(ship.hull)) return `She wants a crew: ${leastFor(ship.hull)} at the very least, and ${WANTS[ship.hull]} to go as she should.`;
    return this.aboard(ship).length && this.mood(ship) < 12 ? 'They stand about with their arms folded, and nobody touches a rope.' : null;
  }

  // ---- For hire -------------------------------------------------------------------------------------

  private key(portId: string): string {
    return `${portId}#${Math.floor(this.g.time / (7 * DAY))}`;
  }
  /** Those looking for a ship at a port this week (none known till asked: `ask`). */
  forHire(portId: string): Hand[] {
    return (this.offers.get(this.key(portId)) ?? []).filter((h) => !this.taken.has(h.p.id) && !this.s.people.dead.has(h.p.id));
  }
  async ask(portId: string): Promise<Hand[]> {
    const s = this.s, m = s.markets.at(portId), key = this.key(portId);
    if (!m || this.offers.has(key)) return this.forHire(portId);
    const seed = s.o.settings.seed, r = mulberry32(hashString(`${seed}#crew#${key}`)), city = m.tier === 'city', small = m.tier === 'village', posts: Post[] = [];
    for (const p of POST_ORDER) if (p !== 'hand' && (!small || s.piracy.isHaven(m))) for (let i = 0; i < (city ? 2 : 1); i++) if (r() < (city ? 0.55 : 0.4) && (m.port || p === 'helm' || p === 'cook')) posts.push(p);
    const den = s.piracy.isHaven(m), n = den ? 9 + Math.floor(r() * 6) : small ? 1 + Math.floor(r() * 2) : city ? 8 + Math.floor(r() * 6) : 4 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) posts.push('hand');
    const { culture, names } = await s.deck.names(`crew#${key}`, posts.length, r, 0.3, portId), f = s.markets.labour(m);
    this.offers.set(key, posts.map((post, i): Hand => {
      const k = post === 'hand' ? 12 + Math.floor(r() * 28) : 24 + Math.floor((r() + r()) * 24);
      const h = this.made(`crew:${key}:${i}`, post, k, wageFor(post, k, f * (den ? 1.4 : 1)), { culture, names: names[i] }, r, !m.port);
      return den ? this.rough(h, r) : h;
    }));
    return this.forHire(portId);
  }
  private made(id: string, post: Post, n: number, wage: number, who: { culture: number; names: { female: boolean; full: string } }, r: () => number, river = false): Hand {
    const p = this.s.deck.folk(id, post === 'hand' && river ? 'boatman' : POSTS[post].trade, r, { ...who, rough: post !== 'mate' && post !== 'surgeon', skill: 14 + Math.floor(r() * 18) });
    p.traits = [NATURES[hashString(`${id}#nature`) % NATURES.length]];
    return { p, post, n, wage, paidTo: this.g.time, mood: MOOD_START, since: this.g.time };
  }

  /** One who has done this before. */
  private rough(h: Hand, r: () => number): Hand {
    h.rogue = true;
    h.p.skill = 28 + Math.floor(r() * 20);
    return h;
  }
  /** Some of a prize's people come across (game/water/piracy.ts). Returns their names. */
  press(ship: OwnShip, n: number, key: string, rogue: boolean): string[] {
    const r = mulberry32(hashString(`press#${key}`)), out: string[] = [], culture = ship.crew?.list[0]?.p.culture ?? 0;
    for (let i = 0; i < n; i++) {
      const female = r() < 0.2, full = (female ? ['Una', 'Brid', 'Hild', 'Maud', 'Sefa'] : ['Arn', 'Tam', 'Odo', 'Wat', 'Kell', 'Joss', 'Perrin', 'Ned'])[Math.floor(r() * (female ? 5 : 8))], k = 15 + Math.floor(r() * 25);
      const h = this.made(`crew:press:${key}:${i}`, 'hand', k, wageFor('hand', k), { culture, names: { female, full } }, r);
      if (rogue) this.rough(h, r);
      h.mood = 48;
      (ship.crew ??= { list: [], day: this.g.time }).list.push(h);
      out.push(h.p.given);
    }
    return out;
  }
  bunksLeft(ship: OwnShip): number {
    return Math.max(0, BUNKS[ship.hull] - this.list(ship).length);
  }
  /** Some of them put aboard another. */
  send(from: OwnShip, to: OwnShip, who: Hand[], day: number): void {
    if (!from.crew) return;
    from.crew.list = from.crew.list.filter((h) => !who.includes(h));
    to.crew = { list: who, day };
    const d = this.s.voyages.v?.deck;
    for (const h of who) {
      if (d) d.folk = d.folk.filter((p) => p.id !== h.p.id);
      const r = this.s.deck.on ? this.s.people.person(h.p.id) : undefined;
      if (r) this.s.people.drop(r);
    }
    if (!from.crew.list.length) from.crew = undefined;
  }

  /** The port she lies at, where hands are taken on and paid off. */
  portOf(ship: OwnShip): string | undefined {
    return this.here(ship) ? this.ships.port()?.id : ship.at.port;
  }
  whyNotHire(ship: OwnShip, h: Hand): string | null {
    const port = this.portOf(ship);
    if (!port || !this.forHire(port).some((x) => x.p.id === h.p.id)) return 'They are not on the quay.';
    if (this.list(ship).length >= BUNKS[ship.hull]) return 'There is not a bunk left.';
    if (h.post !== 'hand' && this.list(ship).some((x) => x.post === h.post)) return `You have a ${POSTS[h.post].name}.`;
    return (this.inv?.money() ?? 0) < h.wage * 2 ? 'You have not two days\' pay for them.' : null;
  }
  hire(ship: OwnShip, id: string): string {
    const port = this.portOf(ship), h = port ? this.forHire(port).find((x) => x.p.id === id) : undefined, why = h ? this.whyNotHire(ship, h) : 'They are not on the quay.';
    if (why || !h) return why ?? 'Not now.';
    this.taken.add(id);
    ship.crew ??= { list: [], day: this.g.time };
    ship.crew.list.push({ ...h, paidTo: this.g.time, since: this.g.time });
    this.s.people.opinions.learn(id, h.p.name, ['name', 'trade'], this.g.time);
    return `${h.p.given} spits in ${h.p.female ? 'her' : 'his'} palm, and you shake on it: ${POSTS[h.post].name}, at ${moneyText(h.wage)} a day.`;
  }
  /** The hands who might be raised to a post nobody holds, the likeliest first. */
  likely(ship: OwnShip, post: Post): { h: Hand; n: number }[] {
    if (post === 'hand' || this.list(ship).some((x) => x.post === post)) return [];
    return this.aboard(ship).filter((h) => h.post === 'hand').map((h) => ({ h, n: raisedTo(post, h.n, (hashString(`${h.p.id}#${post}`) % 100) / 100) })).sort((a, b) => b.n - a.n);
  }
  whyNotRaise(ship: OwnShip, post: Post): string | null {
    const l = this.likely(ship, post);
    if (!l.length) return 'There is nobody to raise.';
    if (this.aboard(ship).length < 3) return 'She has not hands enough to spare one from the ropes.';
    return l.some((x) => x.h.mood >= RAISED_MOOD && (x.h.hurt ?? 0) <= this.g.time && !x.h.quits) ? null : 'Nobody who could do it will do it for you as things are.';
  }
  /** The likeliest of them given a post, and its pay. */
  raise(ship: OwnShip, post: Post): string {
    const why = this.whyNotRaise(ship, post), x = this.likely(ship, post).find((q) => q.h.mood >= RAISED_MOOD && (q.h.hurt ?? 0) <= this.g.time && !q.h.quits);
    if (why || !x) return why ?? 'Not now.';
    const h = x.h, was = h.wage;
    h.post = post;
    h.n = x.n;
    h.raised = true;
    h.p.trade = POSTS[post].trade;
    h.wage = Math.max(was + 1, wageFor(post, x.n));
    this.move(h, 10);
    const d = this.here(ship) ? this.s.voyages.v?.deck : undefined;
    if (d) d.roles[h.p.id] = POSTS[post].role;
    return `You call ${h.p.given} aft, and say it before them all: ${POSTS[post].name}, at ${moneyText(h.wage)} a day. ${h.p.given} looks behind ${h.p.female ? 'her' : 'him'}, to see who you mean. (${cap(skillWord(x.n))} at it, and will learn.)`;
  }
  /** Sailors taken on till she has all the hands she wants, the best first. */
  async makeUp(ship: OwnShip): Promise<string> {
    const port = this.portOf(ship);
    if (!port) return 'There are hands to be had only at a port.';
    const got: string[] = [];
    let why = '';
    for (const h of (await this.ask(port)).filter((x) => x.post === 'hand').sort((a, b) => b.n - a.n)) {
      if (this.list(ship).length + (this.here(ship) ? this.company.length : 0) >= WANTS[ship.hull]) break;
      why = this.whyNotHire(ship, h) ?? '';
      if (why) break;
      this.hire(ship, h.p.id);
      got.push(h.p.given);
    }
    return got.length ? `${listAnd(got)} sign${got.length > 1 ? '' : 's'} on.` : why || (this.manned(ship) >= 1 ? 'She has all the hands she wants.' : 'There is nobody else to be had this week.');
  }
  whyNotDismiss(ship: OwnShip, h: Hand): string | null {
    if (!this.portOf(ship)) return 'Not out here: at a port.';
    return h.ashore ? 'They are with you.' : this.owed(h) > (this.inv?.money() ?? 0) ? `You owe them ${moneyText(this.owed(h))}, and have not got it.` : null;
  }
  /** Paid off, and gone. */
  dismiss(ship: OwnShip, id: string): string {
    const h = this.list(ship).find((x) => x.p.id === id), why = h ? this.whyNotDismiss(ship, h) : 'They are gone.';
    if (!h || why) return why ?? '';
    const sum = this.owed(h), her = h.p.female ? 'her' : 'his';
    if (sum) this.inv?.pay(sum);
    this.drop(ship, h);
    this.s.player?.changed();
    return `${h.p.given} takes ${sum ? moneyText(sum) : 'your hand'}, and goes down the plank with ${her} bag on ${her} shoulder.`;
  }
  private drop(ship: OwnShip, h: Hand): void {
    const c = ship.crew, s = this.s;
    if (!c) return;
    c.list = c.list.filter((x) => x !== h);
    this.actors.delete(h.p.id);
    // (Off the deck, if they are on it; the dead lie where they fell.)
    const d = this.here(ship) ? s.voyages.v?.deck : undefined;
    if (d && !s.people.dead.has(h.p.id)) {
      d.folk = d.folk.filter((p) => p.id !== h.p.id);
      const r = s.deck.on ? s.people.person(h.p.id) : undefined;
      if (r) s.people.drop(r);
    }
    if (!c.list.length) ship.crew = undefined;
  }

  // ---- Pay ------------------------------------------------------------------------------------------

  owed(h: Hand, at = this.g.time): number {
    return Math.max(0, Math.floor(((at - h.paidTo) / DAY) * h.wage));
  }
  wages(ship: OwnShip, at = this.g.time): number {
    return this.list(ship).reduce((t, h) => t + this.owed(h, at), 0);
  }
  perDay(ship: OwnShip): number {
    return this.list(ship).reduce((t, h) => t + h.wage, 0);
  }
  /** Everyone paid what they are owed, as far as the purse goes. Returns what is wanting. */
  pay(ship: OwnShip): number {
    const inv = this.inv, c = ship.crew, all = this.wages(ship);
    if (!inv || !c) return 0;
    if (all > 0) {
      const part = Math.min(1, inv.money() / all);
      let sum = 0;
      for (const h of this.list(ship)) {
        const n = Math.floor(this.owed(h) * part);
        sum += n;
        h.paidTo += (n / h.wage) * DAY;
      }
      if (sum) inv.pay(sum);
      this.s.player?.changed();
      // (A pocketful at last.)
      if (part >= 1 && all >= this.perDay(ship) * 3) this.all(ship, HAPPENS.paid);
    }
    const short = this.wages(ship);
    c.short = short > 0 || undefined;
    return short;
  }
  whyNotDrink(ship: OwnShip): string | null {
    const c = ship.crew;
    if (!c) return 'There is nobody to drink with.';
    if (!this.portOf(ship)) return 'There is no tavern out here.';
    return (this.g.time - (c.drunk ?? -1e9)) / DAY < DRINK_EVERY ? 'They have not got over the last one.' : (this.inv?.money() ?? 0) < this.drinkCost(ship) ? 'You have not the coin.' : null;
  }
  drinkCost(ship: OwnShip): number {
    return this.aboard(ship).length * DRINK;
  }
  drink(ship: OwnShip): string {
    const why = this.whyNotDrink(ship);
    if (why || !ship.crew) return why ?? '';
    this.inv?.pay(this.drinkCost(ship));
    ship.crew.drunk = this.g.time;
    this.all(ship, HAPPENS.drunk);
    this.s.player?.changed();
    this.s.voyages.bide(12);
    return 'A night ashore, and all of it on you. They come back in the grey of the morning, holding one another up, with a goose. Nobody can say where the goose is from.';
  }
  purseOf(ship: OwnShip): number {
    return this.aboard(ship).reduce((t, h) => t + h.wage * PURSE_DAYS, 0);
  }
  whyNotPurse(ship: OwnShip): string | null {
    const c = ship.crew;
    if (!c) return 'There is nobody to share it with.';
    return (this.g.time - (c.purse ?? -1e9)) / DAY < PURSE_EVERY ? 'You did it not long since.' : (this.inv?.money() ?? 0) < this.purseOf(ship) ? 'You have not the coin.' : null;
  }
  /** A week's pay over and above, shared out: their part of a good voyage. */
  purse(ship: OwnShip): string {
    const why = this.whyNotPurse(ship);
    if (why || !ship.crew) return why ?? '';
    this.inv?.pay(this.purseOf(ship));
    ship.crew.purse = this.g.time;
    this.all(ship, HAPPENS.purse);
    for (const h of this.aboard(ship)) this.s.people.opinions.add(h.p.id, h.p.name, 'shared fairly with me', 6, this.g.time, 60);
    this.s.player?.changed();
    return 'You count it out on the hatch cover, in equal heaps, where everyone can see. Someone laughs out loud.';
  }

  // ---- Stores ---------------------------------------------------------------------------------------

  /** Those eating aboard her now; or who would be, with the wanderer and their company (`sailing`). */
  mouths(ship: OwnShip, sailing = this.here(ship)): number {
    return this.aboard(ship).length + (sailing ? 1 + this.company.length : 0);
  }
  /** What they would eat in a day under way (days of one's food). */
  private eats(ship: OwnShip, sailing = this.here(ship)): number {
    return this.mouths(ship, sailing) * cookSaves(this.n(ship, 'cook'));
  }
  /** Days her stores would last under way. */
  days(ship: OwnShip): number {
    return (ship.food ?? 0) / Math.max(1, this.eats(ship, true));
  }
  /** Lots of the hold her stores take up. */
  lots(ship: OwnShip): number {
    return Math.ceil((ship.food ?? 0) / RATIONS_LOT);
  }
  /** What so many days' stores for all aboard come to; as much of it as there is room for. */
  storesFor(ship: OwnShip, days: number): { n: number; cost: number } {
    const port = this.portOf(ship), m = port ? this.s.markets.at(port) : undefined, room = (HULLS[ship.hull].hold - this.ships.cargoIn(ship)) * RATIONS_LOT - (ship.food ?? 0);
    const n = Math.max(0, Math.min(Math.floor(room), Math.ceil(this.eats(ship, true) * days)));
    return { n, cost: Math.ceil(n * RATION_COPPER * (m ? this.s.markets.foodFactor(m) : 1)) };
  }
  buyStores(ship: OwnShip, days: number): string {
    const { n, cost } = this.storesFor(ship, days), inv = this.inv;
    if (!this.portOf(ship)) return 'There is nobody to buy from.';
    if (n <= 0) return 'There is no room for more in the hold.';
    if (!inv?.pay(cost)) return `They come to ${moneyText(cost)}, and you have not got it.`;
    ship.food = (ship.food ?? 0) + n;
    this.s.player?.changed();
    return `Biscuit, pease, salt beef and water, swung aboard for ${moneyText(cost)}: she has stores for ${Math.floor(this.days(ship))} days.`;
  }

  // ---- Humour ---------------------------------------------------------------------------------------

  /** A day at anchor with the lines over the side, everyone at them: into her stores. What came of it. */
  lines(ship: OwnShip): string {
    const r = mulberry32(hashString(`lines#${ship.id}#${Math.floor(this.g.time / DAY)}`)), n = this.fit(ship).length + this.company.length, me = this.s.player, c = me ? check(me, 'fishing', { difficulty: DC.easy, now: this.g.time }) : null;
    let kg = c ? { fine: 6, success: 3.5, near: 2, fail: 1, fumble: 0 }[c.grade] : 0;
    for (let i = 0; i < n; i++) kg += LINES_KG[0] + r() * LINES_KG[1];
    // (Some days they are not there.)
    const luck = 0.4 + r() * 1.1;
    kg *= luck;
    const days = (kg * FISH_DAYS) / Math.max(1, this.mouths(ship));
    ship.food = (ship.food ?? 0) + kg * FISH_DAYS;
    this.all(ship, luck > 1 ? 2 : 0);
    me?.changed();
    return `${luck > 1.1 ? 'The lines come up heavy all day, and the deck is slippery with it' : luck > 0.7 ? 'A fair day at the lines' : 'A long day at the lines, for not very much'}: some ${Math.round(kg)} kg of fish, split and salted for the stores, or ${days < 0.75 ? 'half a day' : days < 1.25 ? 'a day' : days < 1.75 ? 'a day and a half' : `${Math.round(days)} days`} for all aboard.`;
  }
  /** The fish the wanderer carries (raw or cleaned), as days of one's food. */
  carried(): number {
    return (this.inv?.d.items ?? []).reduce((t, i) => (FISHES.test(i.def) ? t + ownWeight(i) * FISH_DAYS : t), 0);
  }
  /** Given to the cook. */
  toPot(ship: OwnShip): string {
    const d = this.carried(), inv = this.inv;
    if (!inv || !d) return 'You have no fish to give.';
    for (const i of [...inv.d.items]) if (FISHES.test(i.def)) inv.drop(i.uid);
    ship.food = (ship.food ?? 0) + d;
    this.all(ship, 1);
    this.s.player?.changed();
    return `${this.best(ship, 'cook')?.who ?? 'Whoever has the pot'} takes the fish from you, and looks at it a long time, and then at you, and very nearly smiles.`;
  }

  /** Something that touches them all. */
  all(ship: OwnShip, by: number): void {
    for (const h of this.aboard(ship)) this.move(h, by);
  }
  /** Something that touches one of them. */
  stir(h: Hand, by: number): void {
    this.move(h, by);
  }
  private move(h: Hand, by: number): void {
    // (Some take things harder than others.)
    h.mood = Math.max(0, Math.min(100, h.mood + by * (by < 0 ? 0.8 + (hashString(`${h.p.id}#skin`) % 50) / 100 : 1)));
  }
  /** What weighs on them now, the heaviest first. */
  causes(ship: OwnShip): Cause[] {
    const c = ship.crew, out: Cause[] = [], port = this.portOf(ship);
    if (!c) return out;
    if (!port && c.hungry) out.push('hungry');
    else if (!port && this.days(ship) < SHORT_DAYS) out.push('half');
    if (c.short) out.push('unpaid');
    if (!port && this.manned(ship) < 0.8) out.push('short');
    if (!port && c.sea !== undefined && (this.g.time - c.sea) / DAY > LONG_DAYS) out.push('long');
    if (!port && !this.n(ship, 'cook') && !HULLS[ship.hull].river) out.push('noCook');
    return out;
  }
  gripe(ship: OwnShip, r: () => number): string {
    const l = GRIPES[this.causes(ship)[0] ?? 'low'];
    return l[Math.floor(r() * l.length) % l.length];
  }
  /** How one says it is with them. */
  tells(id: string): string {
    const f = this.find(id), r = mulberry32(hashString(`${id}#tells#${Math.floor(this.g.time / DAY)}`));
    if (!f) return 'Well enough.';
    if (f.h.quits) return 'I am leaving at the next port. You gave your word I could.';
    return f.h.mood >= 50 ? PRAISE[Math.floor(r() * PRAISE.length)] : this.gripe(f.ship, r);
  }

  // ---- As time passes -------------------------------------------------------------------------------

  /** Each day gone by for every crew, wherever the wanderer is. */
  tick(now: number): void {
    for (const ship of [...this.ships.own]) {
      const c = ship.crew;
      if (!c) continue;
      if (now - c.day > 200 * DAY) c.day = now - 200 * DAY;
      while (ship.crew === c && now - c.day >= DAY) {
        c.day += DAY;
        this.step(ship, c, c.day);
      }
    }
  }

  private step(ship: OwnShip, c: CrewData, t: number): void {
    const s = this.s, here = this.here(ship), port = this.portOf(ship), v = here ? s.voyages.v : null, r = mulberry32(hashString(`${ship.id}#${Math.floor(t / DAY)}`));
    const say = (x: string, bad = false) => {
      if (here) this.g.say(x, undefined, bad ? 'hurt' : undefined);
    };
    this.buried(ship);
    if (!ship.crew) return;
    const half = port ? this.ashoreDay(c) : this.seaDay(ship, c, t, !v || !!v.lying, r, say);
    if (!ship.crew) return;
    this.crafts(ship, t, here, say);
    for (const h of this.aboard(ship)) if (h.raised && h.n < RAISED_MOST) h.n = Math.min(RAISED_MOST, h.n + RAISED_DAY * (1.2 - h.n / RAISED_MOST));
    // Their humour.
    const cook = this.n(ship, 'cook'), lead = here ? s.player?.get(Skills)?.effective('leadership') ?? 0 : 20, long = c.sea !== undefined && (t - c.sea) / DAY > LONG_DAYS;
    let by = port ? DAY_MOOD.port : cook ? Math.min(1.5, cook / 40) : HULLS[ship.hull].river ? 0 : DAY_MOOD.noCook;
    if (c.hungry) by += DAY_MOOD.hungry - c.hungry;
    else if (half) by += DAY_MOOD.half;
    if (c.short) by += DAY_MOOD.unpaid;
    if (long) by += DAY_MOOD.long;
    if (!port && this.manned(ship) < 0.8) by += DAY_MOOD.short;
    by += Math.max(-0.5, Math.min(1, (lead - 20) / 40)) + this.n(ship, 'mate') / 60 + (this.n(ship, 'boatswain') ? 0.4 : 0);
    for (const h of this.aboard(ship)) this.move(h, by + (55 - h.mood) * 0.03);
    if (port) {
      this.leavers(ship, r, here, t);
      // Left in harbour, and nobody to pay them: they drift away, their wages on the harbour's bill.
      if (!here) for (const h of this.aboard(ship)) if ((t - h.paidTo) / DAY > DRIFTS && r() < 0.15) {
        ship.debt = (ship.debt ?? 0) + this.owed(h, t);
        this.drop(ship, h);
      }
      return;
    }
    const l = this.aboard(ship), avg = this.mood(ship);
    // Left at anchor too long, with nothing: they take her in themselves.
    if (!here) return l.length && avg < DESERTS ? this.takeIn(ship, t) : undefined;
    if (l.length && avg < GRUMBLES && t - (c.told ?? -1e9) >= 3 * DAY) {
      const worst = [...l].sort((a, b) => a.mood - b.mood)[0];
      c.told = t;
      say(`${worst.p.given}: "${this.gripe(ship, r)}"${avg < 30 ? ' Nobody laughs, and nobody looks at you.' : ''}`);
    }
    const { angry } = this.sides(ship);
    if (v && !v.event && !v.board && avg < MUTINY && angry.length >= 2 && angry.length * 2 >= l.length && t >= (c.truce ?? 0) && r() < MUTINY_CHANCE) v.event = this.mutiny(ship);
  }
  /** In harbour they eat ashore. */
  private ashoreDay(c: CrewData): boolean {
    c.hungry = undefined;
    c.sea = undefined;
    return false;
  }
  /** At sea they eat of her stores: less at anchor, and half when there is little left. Returns whether on half. */
  private seaDay(ship: OwnShip, c: CrewData, t: number, lying: boolean, r: () => number, say: (x: string, bad?: boolean) => void): boolean {
    c.sea ??= t - DAY;
    const day = this.eats(ship), half = (ship.food ?? 0) < day * SHORT_DAYS, eat = day * (lying ? ANCHOR_EATS : 1) * (half ? 0.5 : 1), had = Math.min(eat, ship.food ?? 0);
    ship.food = Math.max(0, (ship.food ?? 0) - had);
    if (had >= eat * 0.5) {
      c.hungry = undefined;
      return half;
    }
    c.hungry = (c.hungry ?? 0) + 1;
    if (c.hungry === 1) say('The last of the stores is gone. Somebody turns the barrel upside down, and looks into it, to be sure.', true);
    const l = this.aboard(ship);
    if (c.hungry < STARVES || r() >= STARVE_CHANCE || !l.length) return half;
    const h = l[Math.floor(r() * l.length)];
    this.s.people.dead.add(h.p.id);
    say(`${h.p.name} does not wake this morning. There is not much of ${h.p.female ? 'her' : 'him'} to give to the sea.`, true);
    this.buried(ship);
    return half;
  }
  /** The carpenter's day, and the surgeon's. */
  private crafts(ship: OwnShip, t: number, here: boolean, say: (x: string) => void): void {
    const wright = this.n(ship, 'carpenter'), surgeon = this.n(ship, 'surgeon'), a = this.s.player;
    if (wright && ship.sound > 0 && ship.sound < PATCH_TO) ship.sound = Math.min(PATCH_TO, ship.sound + patchDay(wright));
    if (!surgeon) return;
    for (const h of this.aboard(ship)) if ((h.hurt ?? 0) > t) h.hurt! -= (healsBy(surgeon) - 1) * DAY;
    if (!here || !a || !careFor(a, this.g.time, Math.min(0.9, 0.4 + surgeon / 120)).done.length) return;
    say(`${this.best(ship, 'surgeon')!.who} sees to your wounds.`);
    a.changed();
  }

  /** The dead struck off, and mourned; and those who left the wanderer ashore. */
  buried(ship: OwnShip): void {
    const s = this.s;
    for (const h of [...(ship.crew?.list ?? [])]) {
      if (s.people.dead.has(h.p.id)) {
        this.drop(ship, h);
        this.all(ship, HAPPENS.death);
      } else if (h.ashore && !s.company.has(h.p.id)) this.drop(ship, h);
    }
  }

  /** In port: those who have had enough are gone. */
  private leavers(ship: OwnShip, r: () => number, told: boolean, t = this.g.time): void {
    const gone = this.aboard(ship).filter((h) => h.quits || (h.mood < DESERTS && r() < DESERT_CHANCE));
    for (const h of gone) {
      // (What they are owed they have the harbour ask for.)
      ship.debt = (ship.debt ?? 0) + this.owed(h, t) || undefined;
      this.drop(ship, h);
    }
    if (gone.length && told) this.g.say(`${listAnd(gone.map((h) => h.p.given))} ${gone.length > 1 ? 'have gone ashore, with their bags, and will not be back' : `has gone ashore, with ${gone[0].p.female ? 'her' : 'his'} bag, and will not be back`}.`, undefined, 'hurt');
  }
  /** She lies in a port, and the wanderer with her: everyone paid, and those who leave, leave. */
  inPort(ship: OwnShip): void {
    this.buried(ship);
    const c = ship.crew;
    if (!c) return;
    const due = this.wages(ship), short = this.pay(ship);
    c.sea = c.hungry = undefined;
    if (short > 0) this.g.say(`You pay the crew what you can. They are still owed ${moneyText(short)}, and say nothing, all together.`, undefined, 'hurt');
    else if (due) this.g.say(`You pay the crew: ${moneyText(due)}.`);
    this.leavers(ship, () => this.g.dice.random(), true);
  }

  private takeIn(ship: OwnShip, t: number): void {
    const km = (x: { lon: number; lat: number }) => kmBetween(x.lon, x.lat, ship.at.lon, ship.at.lat), m = [...(this.s.markets.nodes ?? [])].filter((x) => x.port).sort((a, b) => km(a) - km(b))[0];
    if (!m) return;
    ship.debt = (ship.debt ?? 0) + this.wages(ship, t);
    ship.at = { lon: m.lon, lat: m.lat, port: m.id, name: m.name };
    ship.since = t;
    this.free(ship);
    this.g.say(`Word comes to you by a carter, who had it from a sailor: your crew grew tired of waiting. They have taken ${ship.name} in to ${m.name}, and left her there for their wages.`, undefined, 'hurt');
  }

  // ---- What happens at sea --------------------------------------------------------------------------

  /** A storm: whether it was met well (the mate standing in for the wanderer, perhaps), how much harm it does her, and the telling. */
  storm(ship: OwnShip, helped: boolean, r: () => number): { helped: boolean; harm: number; text: string } {
    const mate = this.best(ship, 'mate'), held = !helped && !!mate && r() < mateHolds(mate.n), ok = helped || held, l = this.fit(ship);
    let text = held ? ` ${mate!.who} brings her through it, roaring at everyone, and is hoarse for two days.` : '';
    this.all(ship, ok ? HAPPENS.storm : HAPPENS.badStorm);
    if (l.length && r() < (ok ? 0.12 : 0.35)) {
      const h = l[Math.floor(r() * l.length)];
      this.lay(h, 4 + r() * 8);
      text += ` ${h.p.given} is hurt by a falling block, and carried below.`;
    }
    return { helped: ok, harm: stormHarm(this.manned(ship), this.n(ship, 'helm')), text };
  }
  private lay(h: Hand, days: number): void {
    h.hurt = Math.max(h.hurt ?? 0, this.g.time + days * DAY);
  }
  /** One gone over the side: one of them (none if there is nobody for it). */
  overboard(ship: OwnShip, r: () => number): Hand | undefined {
    const l = this.fit(ship).filter((h) => h.post === 'hand' && !h.p.female);
    return l[Math.floor(r() * l.length)];
  }
  fished(ship: OwnShip, id: string, saved: boolean): void {
    const f = this.find(id);
    if (!f) return;
    if (!saved) {
      this.s.people.dead.add(id);
      return this.buried(ship);
    }
    this.all(ship, HAPPENS.saved);
    this.move(f.h, 20);
    this.s.people.opinions.add(id, f.h.p.name, 'had me pulled out of the sea', 25, this.g.time, 120);
  }
  /** A sickness aboard: some laid up by it; fewer, and for less long, with a surgeon or good nursing. Returns the telling. */
  sick(ship: OwnShip, nursed: boolean, r: () => number): string {
    const n = this.n(ship, 'surgeon'), l = this.fit(ship).map((h) => ({ h, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.h), down = l.slice(0, 1 + Math.floor(r() * (n || nursed ? 2 : 4)));
    this.all(ship, HAPPENS.sickness);
    for (const h of down) this.lay(h, (5 + r() * 7) / healsBy(n));
    if (!down.length) return '';
    const text = ` ${listAnd(down.map((h) => h.p.given))} ${down.length > 1 ? 'are' : 'is'} laid up with it.`;
    if (n || nursed || r() >= 0.3) return text;
    this.s.people.dead.add(down[0].p.id);
    this.buried(ship);
    return `${text} ${down[0].p.given} does not get up again.`;
  }
  /** After a fight on deck: who is dead, who is laid up, and how the rest take it. */
  fought(ship: OwnShip, won: boolean): void {
    this.look(ship);
    this.buried(ship);
    this.all(ship, won ? HAPPENS.held : HAPPENS.lost);
  }
  /** A fight the wanderer was not at (game/water/raids.ts): each of them dead of it or not, or laid up. */
  bled(ship: OwnShip, risk: number, r: () => number): { dead: number; hurt: number } {
    let dead = 0, hurt = 0;
    for (const h of this.aboard(ship)) {
      const x = r();
      if (x < risk) {
        this.s.people.dead.add(h.p.id);
        dead++;
      } else if (x < risk * 4) {
        this.lay(h, 4 + r() * 14);
        hurt++;
      }
    }
    this.buried(ship);
    return { dead, hurt };
  }
  /** Those on deck as they are now: kept, and the badly hurt laid up. */
  look(ship: OwnShip): void {
    if (!this.s.deck.on || !this.here(ship)) return;
    for (const h of this.aboard(ship)) {
      const x = this.s.people.person(h.p.id), bar = x?.actor.get(Health)?.summary().bar ?? 1;
      if (x) this.actors.set(h.p.id, x.actor);
      if (bar < 0.75 && (h.hurt ?? 0) <= this.g.time) this.lay(h, ((1 - bar) * 20) / healsBy(this.n(ship, 'surgeon')));
    }
  }
  /** One of them as they were last seen (world/population.ts, `keptActor`). */
  actor(id: string): Actor | undefined {
    const a = this.actors.get(id), h = a?.get(Health), now = this.g.time;
    if (h && now > h.time) h.advance(Math.min(60 * DAY, now - h.time), {}, now);
    return a;
  }

  // ---- Mutiny ---------------------------------------------------------------------------------------

  /** Who is against the wanderer, and who is not. */
  sides(ship: OwnShip): { angry: Hand[]; loyal: Hand[] } {
    const l = this.aboard(ship), loyal = l.filter((h) => h.mood >= GRUMBLES || (h.post === 'mate' && h.mood >= 15) || (h.mood >= 10 && this.s.people.opinions.of(h.p.id, this.g.time) >= 30));
    return { loyal, angry: l.filter((h) => !loyal.includes(h) && h.mood < ANGRY + 10) };
  }
  private price(ship: OwnShip): number {
    return this.wages(ship) + this.perDay(ship) * 14;
  }
  /** They come to the wanderer with it; `again`: words have failed. */
  mutiny(ship: OwnShip, again = false): SeaEvent {
    const { angry } = this.sides(ship), lead = [...(angry.length ? angry : this.aboard(ship))].sort((a, b) => b.n - a.n)[0]?.p;
    return {
      kind: 'mutiny',
      text: again ? `They shout you down. ${lead?.given ?? 'Somebody'} has a marlinspike in ${lead?.female ? 'her' : 'his'} hand now.` : `They are waiting for you by the mast, ${angry.length} of them, and nobody is at the ropes. "${DEMANDS[this.causes(ship)[0] ?? 'low']}," says ${lead?.given ?? 'one of them'}. "So this is how it will be."`,
      options: [
        ...(again ? [] : [{ id: 'talk', label: 'Talk them round (Leadership)' }]),
        { id: 'buy', label: `Pay them what they are owed, and a fortnight's wages over (${moneyText(this.price(ship))})` },
        ...(again ? [] : [{ id: 'word', label: 'Give your word: whoever wants to may leave at the next port' }]),
        { id: 'fight', label: 'Take back the deck, with whoever will stand by you' }, { id: 'yield', label: 'Give them the ship' },
      ],
    };
  }
  answer(id: string): string {
    const ship = this.ships.aboard(), v = this.s.voyages.v, c = ship?.crew, a = this.s.player, now = this.g.time;
    if (!ship || !v || !c || !a) return '';
    const { angry } = this.sides(ship), calm = (to: number) => {
      for (const h of this.aboard(ship)) h.mood = Math.max(h.mood, to);
      c.truce = now + TRUCE * DAY;
    };
    const worse = (said = '') => {
      v.event = this.mutiny(ship, true);
      return `${said}${v.event.text}`;
    };
    if (id === 'talk') {
      const k = check(a, 'leadership', { difficulty: this.mood(ship) < 10 ? DC.hard : DC.routine, now });
      if (!k.ok) return worse();
      calm(k.grade === 'fine' ? 48 : 38);
      return 'You talk. You talk about the ship, and the pay, and what is waiting at the other end, and somewhere in it they stop looking at their hands. One by one they go back to work. It will want more than talk, before long.';
    }
    if (id === 'buy') {
      const cost = this.price(ship);
      if ((this.inv?.money() ?? 0) < cost || !this.inv?.pay(cost)) return worse(`You have not got ${moneyText(cost)}, and they know it. `);
      for (const h of this.list(ship)) h.paidTo = now;
      c.short = undefined;
      calm(50);
      return 'You bring up the chest and pay them, there on the deck, down to the last copper. They take it. Nobody thanks you; but the sails go up.';
    }
    if (id === 'word') {
      for (const h of angry) h.quits = true;
      calm(36);
      return `You give them your word. ${angry.length === 1 ? `${angry[0].p.given} will leave` : `${cap(String(angry.length))} of them will leave`} you at the next port. Till then, they work.`;
    }
    if (id === 'yield') {
      this.adrift = ship.id;
      return 'You unbuckle your belt, and hold it out. They let the boat down for you. They are almost gentle about it.';
    }
    v.board = { foes: angry.map((h) => h.p.id), began: now, crew: 0, mutiny: true };
    return 'You go forward, and somebody swings at you.';
  }
  /** It came to blows, and is over (game/water/boarding.ts). */
  settled(ship: OwnShip, won: boolean): void {
    if (!won) {
      this.adrift = ship.id;
      return background(this.ships.founder().then(() => this.s.redraw()), 'the ship');
    }
    this.look(ship);
    this.buried(ship);
    for (const h of this.aboard(ship)) h.mood = Math.max(h.mood, 34);
    if (ship.crew) ship.crew.truce = this.g.time + 2 * TRUCE * DAY;
  }

  // ---- Ashore with the wanderer ---------------------------------------------------------------------

  whyNotTake(ship: OwnShip, h: Hand): string | null {
    if (h.ashore) return 'They are with you.';
    if ((h.hurt ?? 0) > this.g.time) return 'They are laid up.';
    if (h.mood < GRUMBLES || h.quits) return 'They would not go with you to the end of the plank.';
    if (this.here(ship) ? !this.s.voyages.v?.lying : !ship.at.port) return 'Not under way.';
    return this.s.company.full();
  }
  /** One comes along with the wanderer, on the ship's wages. */
  take(ship: OwnShip, id: string): string {
    const h = this.list(ship).find((x) => x.p.id === id), why = h ? this.whyNotTake(ship, h) : 'They are gone.', s = this.s;
    if (!h || why) return why ?? '';
    const r = s.deck.on ? s.people.person(id) : undefined, a = r?.actor ?? s.people.actorOf(h.p);
    h.ashore = h.been = true;
    this.actors.delete(id);
    s.company.enlist(h.p, a);
    if (r) r.kept = 'follow';
    return `${h.p.given} looks at the ship, and at you. "Is there walking in it?"`;
  }
  /** Those of her crew in the company, back to their posts as the wanderer goes aboard; or one of them, sent back. */
  back(ship: OwnShip, id?: string): void {
    for (const h of this.list(ship)) if (h.ashore && (!id || h.p.id === id)) {
      const a = this.s.company.release(h.p.id);
      if (!a) continue;
      this.actors.set(h.p.id, a);
      h.ashore = undefined;
    }
  }
  /** Why one of the company cannot go back to their ship from here, or null. */
  whyNotBack(id: string): string | null {
    const f = this.find(id);
    if (!f) return 'They have no ship.';
    if (this.here(f.ship)) return null;
    return (f.ship.at.port ? f.ship.at.port === this.s.hereSite()?.id : this.ships.off(f.ship) <= ROW_KM) ? null : `${cap(f.ship.name)} is not here.`;
  }
  /** Their ship lost, or sold: those in the company are free to go, or stay; the rest are gone. */
  free(ship: OwnShip): void {
    for (const h of ship.crew?.list ?? []) {
      const c = h.ashore ? this.s.company.of(h.p.id) : undefined;
      if (c) c.until = this.g.time;
      this.actors.delete(h.p.id);
    }
    ship.crew = undefined;
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(c: CrewData): CrewData {
    return { ...c, list: c.list.map(({ actor: _, ...h }) => {
      const a = this.actors.get(h.p.id);
      return { ...h, p: { ...h.p }, ...(a && (h.been || a.get(Health)?.d.wounds.length) ? { actor: a.toJSON() } : {}) };
    }) };
  }
  takenNow(): string[] {
    return [...this.taken].slice(-80);
  }
  begin(taken: string[] | undefined): void {
    this.taken = new Set(taken ?? []);
    this.actors.clear();
    this.offers.clear();
    this.adrift = null;
  }
  /** (An older save's crew were only a number: given faces.) */
  import(ship: OwnShip, c: CrewData | { n: number; paidTo: number }): CrewData {
    if ('list' in c) return { ...c, list: c.list.map(({ actor, ...h }) => {
      if (actor) this.actors.set(h.p.id, Actor.fromJSON(actor));
      return { ...h, p: { ...h.p } };
    }) };
    const r = mulberry32(hashString(`${ship.id}#old`)), river = HULLS[ship.hull].river, posts: Post[] = river ? ['helm'] : ['mate', 'helm', 'cook'];
    ship.food ??= 20 * (c.n + 1);
    return { day: this.g.time, list: Array.from({ length: c.n }, (_, i) => {
      const post = posts[i] ?? 'hand', female = r() < 0.3, k = 20 + Math.floor(r() * 25), full = (female ? ['Una', 'Brid', 'Hild', 'Maud', 'Sefa'] : ['Arn', 'Tam', 'Odo', 'Wat', 'Kell'])[i % 5];
      return { ...this.made(`crew:${ship.id}:old:${i}`, post, k, wageFor(post, k), { culture: 0, names: { female, full } }, r, river), paidTo: c.paidTo };
    }) };
  }
}
