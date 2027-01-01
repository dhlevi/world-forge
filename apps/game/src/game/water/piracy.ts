/**
 * Ships met at sea by one of the wanderer's own (docs/design/water.md, W6e): run from, run down, boarded and taken; and what comes
 * of it.
 *
 * - **A sail** sighted may be left alone, hailed, or given chase. Pirates, and the ships of a realm that wants the wanderer, give
 *   chase themselves. A chase goes by the two ships' way and how the sails are worked, turn by turn.
 * - **Come up with,** a ship may strike without a blow (Intimidation, and how many stand at the rail); or she is boarded, the two
 *   ships lashed together and both walked about (game/water/boarding.ts). Pirates and ships of war board in their turn.
 * - **A prize:** her chest, her cargo, those of her people who will sign, and herself, if there are hands to sail her.
 * - **Piracy** puts a price on the wanderer's head in the realm whose ship it was: its ports are shut to them, ships of theirs lying
 *   there are seized, its watch know the face, and its ships of war come looking. Taken, they stand trial for it. It fades
 *   slowly; a pardon can be bought.
 * - **Pirates** taken are the other way about: a bounty from any harbourmaster.
 * - **Some have a name** (game/water/rovers.ts): dead or in irons, they are worth more than their crews. Under a **letter of marque**
 *   (game/water/marque.ts) an enemy's ship is a lawful prize.
 * - **Havens:** some small ports ask no questions. Marked cargo and stolen ships are sold there, and rough hands signed.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { check, DC } from '../../actors/checks';
import { moneyText, Skills } from '../../actors/components/index';
import { GOODS } from '../../actors/data/goods';
import { Inventory } from '../../actors/items/inventory';
import { leastFor } from '../../rules/crew';
import { HULLS, RESALE, wayOf, type Hull } from '../../rules/own-ship';
import {
  BOUNTY, FADES, HANGS, GAP, gains, gapWords, HANDS_SHARE, havenHash, hullOf, LIGHTEN, LIGHTENS, LIKES, LIKES_AT, LOST, MEAN, MINDS, MINDS_AT, navyChance, PARDON_OVER, PRICE, PRICE_BURNT, PRICE_DEAD, PRICE_TAKEN, PRICE_TRIED, SAILS, SIGHT, SIGHT_ODDS,
  TRIBUTE, TRIBUTE_CARGO, WORD_DAYS, type SailKind,
} from '../../rules/piracy';
import { shipName } from '../../rules/ship';
import { careFor } from '../../rules/treatment';
import { harshness, Law } from '../../world/law';
import { PRIVATEER, plainName, TAKES } from '../../rules/rovers';
import { feeling, valuesOf } from '../../rules/values';
import { cap, kmBetween, listAnd, DAY } from '../../util';
import type { MarketNode, SitePlace } from '../../worker/protocol';
import type { PlaySession } from '../session';
import type { BoardData } from './boarding';
import type { OwnShip } from './ships';
import type { SeaEvent } from './voyages';

/** A ship met with. */
export interface Sail {
  kind: SailKind;
  name: string;
  hull: Hull;
  /** The realm whose ship she is (none: a pirate, or nobody's). */
  realm?: number;
  hands: number;
  lots: [number, number][];
  chest: number;
  sound: number;
  seed: number;
  /** Whether she is after the wanderer; how far off; and how it stands. */
  hunts: boolean;
  gap: number;
  state: 'sighted' | 'chase' | 'alongside' | 'taken';
  /** Called on to strike, and would not. */
  defied?: boolean;
  /** Struck without a blow. */
  struck?: boolean;
  /** Done already, of what can be done with a prize. */
  did?: string[];
  dead?: number;
  /** Whose she is, if it is a captain with a name (the port they sail from), and that they are dead or in irons. */
  rover?: string;
  ended?: boolean;
  /** A lawful prize (game/water/marque.ts). */
  lawful?: boolean;
}
/** Whether nobody will ask where she was had from. */
const clean = (x: Sail): boolean => x.kind === 'pirate' || !!x.lawful;
export interface Head {
  name: string;
  price: number;
  /** When last added to. */
  t: number;
}
export interface PiracyData {
  sail?: Sail;
  heads: Record<number, Head>;
  /** Owed by the harbourmasters, for pirates accounted for; and how many ships of each sort have been taken. */
  bounty?: number;
  taken?: Partial<Record<SailKind, number>>;
  havens: string[];
  /** Towns where the charge is posted. */
  posted?: string[];
}

export class Piracy {
  d: PiracyData = { heads: {}, havens: [] };
  private lastDay = -1;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private get ship(): OwnShip | undefined {
    return this.s.ships.aboard();
  }

  // ---- The price on a head --------------------------------------------------------------------------

  /** What a realm has on the wanderer's head now (0: nothing). */
  price(realm: number | undefined): number {
    const h = realm === undefined ? undefined : this.d.heads[realm];
    return h ? Math.max(0, Math.round(h.price - (FADES * (this.g.time - h.t)) / DAY)) : 0;
  }
  /** Where the wanderer is wanted for it, the dearest first. */
  wanted(): { realm: number; name: string; price: number }[] {
    return Object.entries(this.d.heads).map(([k, h]) => ({ realm: Number(k), name: h.name, price: this.price(Number(k)) })).filter((x) => x.price > 0).sort((a, b) => b.price - a.price);
  }
  private add(realm: number | undefined, sum: number): void {
    if (realm === undefined || realm < 0 || sum <= 0) return;
    const was = this.price(realm), name = this.s.realms.realm(realm)?.name ?? this.d.heads[realm]?.name ?? 'the realm';
    this.d.heads[realm] = { name, price: was + Math.round(sum), t: this.g.time };
    this.g.say(was ? `${cap(name)} will have raised the price on your head: ${moneyText(this.price(realm))}, as you reckon it.` : `Word will reach ${name} in a few days, and there will be a price on your head there: ${moneyText(this.price(realm))}, as you reckon it. Its ports are no place for you now, nor for any ship of yours.`, undefined, 'hurt');
  }
  /** Taken in the way of war: thought of as a pirate by half, and never to be hanged for it. */
  private privateer(realm: number, sum: number): void {
    const was = this.price(realm), by = Math.min(sum * PRIVATEER, Math.max(0, HANGS - 1 - was));
    this.add(realm, by);
  }
  /** The crown's part of a privateer's prizes, kept back (game/water/marque.ts). */
  owes(realm: number, sum: number): void {
    this.add(realm, sum * 1.5);
  }
  clear(realm: number): void {
    delete this.d.heads[realm];
    const gone = (this.d.posted ?? []).filter((id) => this.s.markets.at(id)?.realm === realm);
    for (const id of gone) this.s.law.served(id);
    this.d.posted = (this.d.posted ?? []).filter((id) => !gone.includes(id));
  }

  // ---- Ports ----------------------------------------------------------------------------------------

  /** Whether a port asks no questions. */
  isHaven(m: MarketNode | undefined): boolean {
    return !!m?.port && m.tier !== 'city' && (!m.nw || !!m.colony || this.d.havens.includes(m.id)) && havenHash(this.s.o.settings.seed, m.id);
  }
  haven(id: string | null | undefined): boolean {
    return !!id && this.isHaven(this.s.markets.at(id));
  }
  known(): MarketNode[] {
    return this.d.havens.map((id) => this.s.markets.at(id)).filter((m): m is MarketNode => !!m);
  }
  /** The nearest haven not yet known of: told of. */
  private hear(lon: number, lat: number): MarketNode | null {
    const m = (this.s.markets.nodes ?? []).filter((x) => this.isHaven(x) && !this.d.havens.includes(x.id)).sort((a, b) => kmBetween(lon, lat, a.lon, a.lat) - kmBetween(lon, lat, b.lon, b.lat))[0];
    if (m) this.d.havens.push(m.id);
    return m ?? null;
  }
  /** Whether a port is shut to the wanderer's ships. */
  shut(id: string | null | undefined): string | null {
    const m = id ? this.s.markets.at(id) : undefined;
    if (!m || this.isHaven(m) || !this.price(m.realm)) return null;
    return `${m.name} is a port of ${this.d.heads[m.realm].name}, which has a price on your head: she would be taken at the quay. (You might lie off it, and row ashore in the dark.)`;
  }

  // ---- Met with -------------------------------------------------------------------------------------

  private made(kind: SailKind, r: () => number, realm?: number, home?: string): Sail {
    const d = SAILS[kind], v = this.s.voyages.v!, [lon, lat] = this.s.voyages.at(), hull = hullOf(kind, r()), k = hull === 'carrack' ? 2 : 1, between = (x: readonly [number, number]) => x[0] + Math.floor(r() * (x[1] - x[0] + 1));
    const near = (this.s.markets.nodes ?? []).filter((m) => m.port && m.realm >= 0 && !this.isHaven(m)).sort((a, b) => kmBetween(lon, lat, a.lon, a.lat) - kmBetween(lon, lat, b.lon, b.lat)).slice(0, 5);
    const lots: [number, number][] = [];
    for (let left = between(d.lots) * k; left > 0;) {
      const n = Math.min(left, 2 + Math.floor(r() * 7)), g = Math.floor(r() * GOODS.length), had = lots.find((l) => l[0] === g);
      if (had) had[1] += n;
      else lots.push([g, n]);
      left -= n;
    }
    const seed = hashString(`${v.seed}#sail#${Math.floor(this.g.time / 3600)}`);
    // (One with a name, in their own waters.)
    const c = kind !== 'pirate' ? null : home !== undefined ? (home ? this.s.rovers.captain(home) : null) : this.s.rovers.pick(lon, lat, r), has = c ? this.s.rovers.rec(c.home).has : undefined;
    if (c) return { kind, name: c.ship, hull: c.hull, hands: c.hands, lots: has ? has.lots.map((l): [number, number] => [...l]) : lots, chest: Math.round(between(d.chest) * 1.4), sound: has?.sound ?? 0.7 + r() * 0.3, seed, hunts: false, gap: GAP, state: 'sighted', rover: c.home };
    return {
      kind, name: shipName(seed), hull, hands: between(d.hands) + (k - 1) * 3, lots, chest: between(d.chest) * k, sound: 0.55 + r() * 0.4, seed, hunts: false, gap: GAP, state: 'sighted',
      ...(kind === 'pirate' ? {} : { realm: realm ?? near[Math.floor(r() * near.length)]?.realm }),
    };
  }
  private flag(x: Sail): string {
    const n = x.realm === undefined ? undefined : this.s.realms.realm(x.realm)?.name ?? this.d.heads[x.realm]?.name;
    return n ? ` of ${n}` : '';
  }
  /** What she is, in words ("a merchantman of Orlan, the Weary Gull"). */
  words(x: Sail): string {
    return x.rover ? `${x.name}, and ${this.s.rovers.captain(x.rover).name}` : `${SAILS[x.kind].near}${this.flag(x)}, ${x.name}`;
  }

  /** The end of a day at sea aboard one's own: a sail, perhaps, or one that has come looking. */
  sight(r: () => number): SeaEvent | null {
    const v = this.s.voyages.v;
    if (!v?.own || v.kind !== 'ship') return null;
    const [lon, lat] = this.s.voyages.at(), near = (this.s.markets.nodes ?? []).filter((m) => m.port).sort((a, b) => kmBetween(lon, lat, a.lon, a.lat) - kmBetween(lon, lat, b.lon, b.lat))[0];
    if (near && r() < navyChance(this.price(near.realm))) return this.hunted('navy', r, near.realm);
    if (r() >= SIGHT) return null;
    // (A pirate among them by the waters: game/water/rovers.ts.)
    const waters = this.s.rovers.waters(lon, lat), odds = SIGHT_ODDS.map(([k, w]) => [k, k === 'pirate' ? w * waters : w] as const);
    let k = r() * odds.reduce((t, [, w]) => t + w, 0);
    const kind = odds.find(([, w]) => (k -= w) < 0)?.[0] ?? 'trader', x = (this.d.sail = this.made(kind, r)), c = x.rover ? this.s.rovers.captain(x.rover) : null;
    if (c) return this.event(this.s.rovers.forgives(c) ? `${cap(c.look)}. It is ${c.name}, whom you let go once with a whole skin. ${cap(x.name)} dips her sail to you, gravely, and stands off. That is that paid.` : `${this.s.rovers.meets(c)} She is in no hurry to come nearer.`);
    // (With a letter of marque, the flag is the first thing looked for.)
    const flag = this.s.marque.d && !this.s.marque.d.over && x.realm !== undefined ? ` Through the glass, she flies the colours${this.flag(x)}${this.s.marque.lawful(x.realm) ? ': an enemy, and a lawful prize' : ', and is none of your business'}.` : '';
    return this.event(`${cap(SAILS[kind].far)}, off the ${['port', 'starboard'][Math.floor(r() * 2)]} bow. She has seen you too, by the way she holds on.${x.kind === 'pirate' ? ' She is in no hurry to come nearer.' : ''}${flag}`);
  }
  /** One that gives chase to the wanderer. */
  hunted(kind: 'pirate' | 'navy', r: () => number, realm?: number): SeaEvent {
    const x = (this.d.sail = this.made(kind, r, realm)), c = x.rover ? this.s.rovers.captain(x.rover) : null;
    if (c && this.s.rovers.forgives(c)) return this.event(`A sail has been closing on you since dawn: ${c.look}. It is ${c.name}, whom you let go once with a whole skin. ${cap(x.name)} comes near enough for you to be looked at, and bears away. That is that paid.`);
    x.hunts = true;
    x.state = 'chase';
    if (c) return this.event(`A sail has been closing on you since dawn. ${this.s.rovers.meets(c)}`);
    return this.event(kind === 'pirate' ? 'A low ship with a dark sail has been closing on you since dawn: pirates.' : `A tall ship has altered her course to match yours, and then altered it again. She breaks out a pennant: a ship of war${this.flag(x)}. Somebody aboard her has your description.`);
  }

  /** Come at where she lay, the wanderer rowed out to her in time (game/water/raids.ts). */
  raided(home: string | undefined, r: () => number): SeaEvent {
    const x = (this.d.sail = this.made('pirate', r, undefined, home ?? ''));
    x.hunts = true;
    x.state = 'chase';
    x.gap = 0.7;
    return this.event(`You come up over the side with the first of their boats a bowshot off. ${x.rover ? this.s.rovers.meets(this.s.rovers.captain(x.rover)) : 'Nobody aboard knows who they are.'} There might be time to cut the cable.`);
  }

  private mine(ship: OwnShip): number {
    return HULLS[ship.hull].kmDay * wayOf(ship.sound) * this.s.ships.crew.way(ship);
  }
  /** What there is to do about her now. */
  private event(text: string): SeaEvent {
    const x = this.d.sail!, ship = this.ship, o = (id: string, label: string) => ({ id: `sail:${id}`, label }), out: SeaEvent['options'] = [], who = SAILS[x.kind].near.replace(/^an? /, 'the ');
    if (x.state === 'sighted') {
      out.push(o('leave', 'Hold your course, and let her go by'));
      if (x.kind !== 'pirate') out.push(o('hail', 'Come up and speak with her'));
      out.push(o('chase', x.kind === 'pirate' ? 'Give chase: there is a bounty on her kind' : 'Give chase, and run no flag up'));
    } else if (x.state === 'chase') {
      text += ` She is ${gapWords(x.gap)}${ship ? `, and ${this.mine(ship) > SAILS[x.kind].kmDay * 1.04 ? 'you have the legs of her' : this.mine(ship) < SAILS[x.kind].kmDay * 0.96 ? 'she is the faster ship' : 'there is nothing between you for speed'}` : ''}.`;
      if (x.hunts) {
        out.push(o('run', 'Crowd on sail, and run (Sailing)'));
        if (this.s.cargo.at('aboard').length) out.push(o('lighten', 'Heave a third of the cargo over the side, and run'));
        out.push(o('stand', 'Come about, and meet her'));
        const deal = this.deals(x);
        if (x.kind !== 'pirate') out.push(o('strike', 'Heave to, and give yourself up'));
        else if (deal) out.push(o('pay', `Heave to, and buy them off (${moneyText(this.tribute(deal[0]))}${deal[1] ? ', and what they fancy of the cargo' : ''})`));
      } else out.push(o('press', 'Crowd on sail after her (Sailing)'), ...(x.kind === 'pirate' ? [] : [o('false', 'Run up a friendly flag, and wave (Deception)')]), o('leave', 'Give it up'));
    } else if (x.state === 'alongside') {
      if (!x.defied) out.push(o('call', `Call on ${who} to strike (Intimidation)`));
      out.push(o('board', 'Lay her aboard'), o('leave', 'Sheer off'));
    } else out.push(...this.spoils(x));
    return { kind: 'sail', text, options: out };
  }
  /** What they would take to sheer off, of the purse and of the cargo; or null: there is no dealing with them. */
  private deals(x: Sail): [number, number] | null {
    if (!x.rover) return [TRIBUTE, TRIBUTE_CARGO];
    const q = this.s.rovers.rec(x.rover), t = TAKES[this.s.rovers.captain(x.rover).temper];
    return !t || q.grudge || q.has ? null : [t[0] * (q.paid ? 0.7 : 1), t[1]];
  }
  private tribute(share = TRIBUTE): number {
    const m = this.inv?.money() ?? 0;
    return Math.min(m, Math.max(5, Math.round(m * share)));
  }

  // ---- Answered -------------------------------------------------------------------------------------

  /** What the wanderer does about it. What comes next is put to them in its turn (`v.event`). */
  answer(option: string): string {
    const v = this.s.voyages.v, x = this.d.sail, ship = this.ship, a = this.s.player, id = option.replace(/^sail:/, ''), now = this.g.time;
    if (!v || !x || !ship || !a) {
      this.d.sail = undefined;
      return '';
    }
    const r = mulberry32(x.seed ^ hashString(`${id}#${Math.round(x.gap * 100)}#${x.did?.length ?? 0}`)), next = (text: string): string => {
      v.event = this.event(text);
      return v.event.text;
    };
    if (x.state === 'taken') return this.spoil(x, id, ship, next);
    const work = (): number => {
      const c = check(a, a.get(Skills)?.level('sailing') ? 'sailing' : 'athletics', { difficulty: DC.routine, now });
      return c.grade === 'fine' ? 1 : c.ok ? 0.5 : c.grade === 'fumble' ? -1 : -0.4;
    };
    switch (id) {
      case 'leave':
        this.d.sail = undefined;
        return x.state === 'sighted' ? 'You hold your course. By evening there is nothing there but the line.' : x.state === 'chase' ? 'You let her go, and come back to your course. Nobody aboard says anything about it.' : 'You sheer off. On her deck somebody is shaking, and somebody else is laughing at them.';
      case 'hail': {
        this.d.sail = undefined;
        this.s.ships.crew.all(ship, 2);
        return `${cap(this.words(x))}. You lie within hail for an hour, and shout across the water. ${this.s.voyages.gossip(r)} It is good to hear a voice you do not know.`;
      }
      case 'chase':
        x.state = 'chase';
        return next(`You put the helm over. She looks at it for a while; then she shakes out another sail. She is ${SAILS[x.kind].near}${this.flag(x)}.`);
      case 'stand':
        return this.fight(x, 'You bring her round into the wind, and wait for them with what you have in your hands.');
      case 'board':
        return this.fight(x, x.kind === 'navy' ? 'You lay your ship against a ship of war. It is a thing people will tell.' : 'The two hulls come together, and grind. Grapnels go over.');
      case 'pay': {
        const [share, of] = this.deals(x) ?? [TRIBUTE, TRIBUTE_CARGO], c = this.tribute(share), lost = of ? this.s.cargo.lose(of, r) : '', was = x.rover ? this.s.rovers.rec(x.rover).paid : 0;
        if (x.rover) this.s.rovers.paid(x.rover);
        if (c) this.inv?.pay(c);
        this.d.sail = undefined;
        return `They come alongside, all courtesy, and take ${c ? moneyText(c) : 'nothing, for you have nothing'}${lost ? `, and ${lost}` : ''}. ${x.rover ? `${cap(plainName(this.s.rovers.captain(x.rover)))} ${was ? 'asks after your health, like a creditor' : 'wishes you a pleasant voyage, and will know you again'}.` : 'Their master wishes you a pleasant voyage. He seems to mean it.'}`;
      }
      case 'strike':
        this.d.sail = undefined;
        this.arrested = x.realm ?? -1;
        return 'You heave to, and hold your hands where they can be seen.';
      case 'false': {
        const c = check(a, 'deception', { difficulty: DC.routine, now });
        if (c.ok) {
          x.state = 'alongside';
          x.gap = 0;
          return next('She backs her sails to wait for you. Someone on her deck waves back. You are almost aboard her before the waving stops.');
        }
        x.gap += 0.8;
        return this.chased(x, 'She is not fooled, and stands away from you.', next);
      }
      case 'call': {
        const odds = (this.s.ships.crew.hands(ship) - x.hands) * 4, name = Math.min(20, (this.d.taken?.trader ?? 0) * 4 + (this.d.taken?.coaster ?? 0) * 2);
        const c = check(a, 'intimidation', { difficulty: x.kind === 'pirate' ? DC.hard : x.kind === 'navy' ? DC.heroic : DC.routine, now, mods: [{ why: 'hands at the rail', value: odds }, ...(name ? [{ why: 'your name', value: name }] : [])] });
        if (!c.ok) {
          x.defied = true;
          return next(x.kind === 'pirate' ? 'They laugh. Something is thrown, and falls short.' : 'Nobody answers. Then somebody on her deck begins handing out spears.');
        }
        x.struck = true;
        return this.took(x, 'There is some shouting aboard her, and then none. Her sail comes down with a run.', next);
      }
      default: {
        // Run from, or run after.
        const worked = work(), hers = SAILS[x.kind].kmDay * (0.75 + 0.25 * x.sound);
        if (id === 'lighten') this.s.cargo.lose(LIGHTEN, () => 0.5);
        const by = gains(this.mine(ship), hers, worked, r()) + (id === 'lighten' ? LIGHTENS : 0);
        x.gap += x.hunts ? by : -by;
        return this.chased(x, id === 'lighten' ? 'Bales go over the side, one after another, and bob away astern. She lifts.' : worked > 0 ? 'You get every rag on her that will hold wind, and she leans to it.' : 'A sheet carries away, and it is a long time before anyone gets hold of it.', next);
      }
    }
  }
  private chased(x: Sail, text: string, next: (t: string) => string): string {
    if (x.gap >= LOST) {
      this.d.sail = undefined;
      return `${text} ${x.hunts ? 'By dusk she is a scratch on the sky; and in the morning there is no sky, only fog, and nobody in it but you.' : 'She draws away, and the dark comes down between you. You have lost her.'}`;
    }
    if (x.gap > 0) return next(text);
    x.gap = 0;
    if (!x.hunts) {
      x.state = 'alongside';
      return next(`${text} You come up with her, and take the wind out of her sails: ${this.words(x)}, with ${x.hands} or so on deck.`);
    }
    return this.fight(x, `${text} It is not enough. ${x.kind === 'pirate' ? 'They are alongside.' : 'She ranges up beside you, and her marines are standing along the rail.'}`);
  }
  /** The two ships laid together (game/water/boarding.ts). */
  private fight(x: Sail, text: string): string {
    const v = this.s.voyages.v!;
    x.state = 'alongside';
    v.board = { ...this.alongside()!, sail: { ...this.alongside()!.sail!, hunts: x.hunts } };
    return text;
  }

  /** She has struck, and is gone over: laid alongside as she is. */
  alongside(): BoardData | undefined {
    const x = this.d.sail;
    if (!x) return undefined;
    const c = x.rover && !x.ended ? this.s.rovers.captain(x.rover) : null;
    return { foes: [], began: this.g.time, crew: 0, sail: { name: x.name, hull: HULLS[x.hull].plan, kind: x.kind, hands: x.hands, hunts: false, seed: x.seed, ...(c ? { captain: { id: this.captainId(x), name: plainName(c), female: c.female, culture: c.culture, skill: c.skill } } : {}) } };
  }

  private captainId(x: Sail): string {
    return `rover:${x.rover}:${this.s.rovers.rec(x.rover!).gen}`;
  }

  /** Given up to a realm's ship: carried in to stand trial (told once the window is put away: `carried`). */
  arrested: number | null = null;

  // ---- Fought (game/water/boarding.ts) --------------------------------------------------------------

  /** She is taken, by force. */
  won(dead: number): void {
    const x = this.d.sail, v = this.s.voyages.v;
    if (!x || !v) return;
    x.dead = dead;
    if (x.rover && this.s.people.dead.has(this.captainId(x))) this.end(x);
    this.took(x, 'She is yours.', (t) => {
      v.event = this.event(t);
      return t;
    });
  }
  /** The wanderer beaten: thrown back, plundered, or taken. */
  beaten(): void {
    const x = this.d.sail;
    this.d.sail = undefined;
    if (!x) return;
    if (x.kind === 'navy') this.arrested = x.realm ?? -1;
    else if (x.kind !== 'pirate' && !this.s.marque.lawful(x.realm)) this.add(x.realm, PRICE_TRIED);
    // (They have had what they wanted, and think no worse of the wanderer for it.)
    if (x.rover) this.s.rovers.rec(x.rover).grudge = undefined;
  }
  /** One killed on another's deck, where they came aboard (game/water/boarding.ts). */
  slew(home: string): void {
    this.end({ rover: home } as Sail);
  }
  /** Who comes over the rail of a ship the wanderer is only a passenger of. */
  comers(r: () => number): { text: string; captain?: BoardData['captain'] } {
    const c = this.s.rovers.pick(...this.s.voyages.at(), r), x: Pick<Sail, 'rover'> = { rover: c?.home };
    return c ? { text: ` ${this.s.rovers.meets(c)}`, captain: { id: this.captainId(x as Sail), home: c.home, name: plainName(c), female: c.female, culture: c.culture, skill: c.skill } } : { text: '' };
  }
  /** A captain with a name, dead or in irons: what is offered for them is owed. */
  private end(x: Sail): void {
    if (!x.rover || x.ended) return;
    x.ended = true;
    const c = this.s.rovers.captain(x.rover);
    this.d.bounty = (this.d.bounty ?? 0) + this.s.rovers.ended(x.rover);
    this.s.reputation.deed('hero', 8, 6, {}, undefined, `rid the sea of ${c.name}`);
    this.g.say(`${cap(c.name)}, is done with the sea. There is ${moneyText(c.worth)} on that head, of any harbourmaster.`);
  }
  private took(x: Sail, text: string, next: (t: string) => string): string {
    x.state = 'taken';
    x.did = [];
    this.d.taken = { ...this.d.taken, [x.kind]: (this.d.taken?.[x.kind] ?? 0) + 1 };
    const ship = this.ship, rep = this.s.reputation;
    let law = '';
    if (x.kind === 'pirate') {
      this.d.bounty = (this.d.bounty ?? 0) + x.hands * BOUNTY;
      rep.deed('warrior', 5, 5, {}, undefined, 'took a pirate ship at sea');
    } else if (this.s.marque.lawful(x.realm)) {
      const value = x.lots.reduce((t, [g, n]) => t + GOODS[g].base * 100 * n, 0) + x.chest;
      x.lawful = true;
      law = this.s.marque.prize(value);
      rep.deed('warrior', x.kind === 'navy' ? 9 : 4, 4, {}, undefined, 'took enemy ships at sea');
      if (x.realm !== undefined) this.privateer(x.realm, PRICE[x.kind] + value * PRICE_TAKEN);
      if (ship) this.s.ships.crew.all(ship, 3);
    } else {
      this.s.marque.broken();
      rep.deed('villainy', x.kind === 'navy' ? 9 : 6, 4, {}, undefined, 'took ships at sea');
      const value = x.lots.reduce((t, [g, n]) => t + GOODS[g].base * 100 * n, 0) + x.chest;
      this.add(x.realm, PRICE[x.kind] + PRICE_DEAD * (x.dead ?? 0) + value * PRICE_TAKEN);
      // (Some of the hands did not sign for this; and some have been waiting for it.)
      if (ship) for (const h of this.s.ships.crew.aboard(ship)) if (!h.rogue) {
        const f = feeling(valuesOf(h.p), 'extortion').v;
        this.s.ships.crew.stir(h, f <= MINDS_AT ? MINDS : f >= LIKES_AT ? LIKES : -3);
      }
    }
    return next(`${text} ${cap(x.rover ? x.name : this.words(x))}: ${x.lots.length ? `${this.s.cargo.words(x.lots.map(([k, n]) => ({ k, n, paid: 0, at: '' })))} in the hold` : 'nothing in the hold but ballast'}, and a chest in the master's cabin.${law}${x.rover && !x.ended ? ` ${cap(plainName(this.s.rovers.captain(x.rover)))} is among those left standing, and looks at you with interest.` : ''}`);
  }

  // ---- The prize ------------------------------------------------------------------------------------

  private room(): number {
    const ship = this.ship;
    return ship ? HULLS[ship.hull].hold - this.s.ships.held(ship) : 0;
  }
  /** Those who could be spared to sail her. */
  private spare(x: Sail, ship: OwnShip) {
    const c = this.s.ships.crew, l = c.fit(ship), n = leastFor(x.hull), keep = leastFor(ship.hull) - this.s.company.following().length;
    return l.length - n >= Math.max(0, keep) ? [...l].sort((a, b) => Number(a.post !== 'hand') - Number(b.post !== 'hand')).slice(0, n) : null;
  }
  /** Where a prize can be taken: a pirate's to any honest port; anyone else's to a haven. */
  private harbour(x: Sail): MarketNode | null {
    const [lon, lat] = this.s.voyages.at(), l = clean(x) ? (this.s.markets.nodes ?? []).filter((m) => m.port && !this.shut(m.id)) : this.known();
    return [...l].sort((a, b) => kmBetween(lon, lat, a.lon, a.lat) - kmBetween(lon, lat, b.lon, b.lat))[0] ?? null;
  }
  private spoils(x: Sail): SeaEvent['options'] {
    const ship = this.ship!, did = new Set(x.did), out: SeaEvent['options'] = [], o = (id: string, label: string) => out.push({ id: `sail:${id}`, label }), lots = x.lots.reduce((t, l) => t + l[1], 0), room = this.room();
    if (x.chest) {
      o('share', `Break open her chest (${moneyText(x.chest)}), half of it to the hands`);
      o('keep', 'Break open her chest, and keep it');
    }
    if (lots && room > 0) o('hold', `Shift her cargo across (${Math.min(lots, room)} of ${lots} lots)`);
    if (x.rover && !x.ended) o('irons', `Put ${plainName(this.s.rovers.captain(x.rover))} in irons, for the ${moneyText(this.s.rovers.captain(x.rover).worth)} offered`);
    if (!did.has('sign') && x.kind !== 'navy') o('sign', 'Ask which of them will sail with you');
    if (!did.has('ask') && x.kind === 'pirate') o('ask', 'Ask them where they were bound');
    const to = this.harbour(x);
    if (to && this.spare(x, ship)) o('prize', `Put ${leastFor(x.hull)} hands aboard her, to take her in to ${to.name}`);
    if (!did.has('look')) o('look', 'Go aboard, and look her over yourself');
    o('go', x.kind === 'pirate' ? `Take their arms and sails, and leave them to the sea${x.rover && !x.ended ? ' (and their captain owing you a life)' : ''}` : 'Cast off, and let her go');
    if (x.kind !== 'navy') o('burn', 'Put them in their boats, and burn her');
    return out;
  }
  private spoil(x: Sail, id: string, ship: OwnShip, next: (t: string) => string): string {
    const crew = this.s.ships.crew, r = mulberry32(x.seed ^ hashString(id)), inv = this.inv;
    x.did ??= [];
    x.did.push(id);
    if (id === 'share' || id === 'keep') {
      const c = x.chest, theirs = id === 'share' && crew.aboard(ship).length ? Math.floor(c * HANDS_SHARE) : 0;
      x.chest = 0;
      inv?.earn(c - theirs);
      this.s.player?.changed();
      crew.all(ship, id === 'share' ? 12 : MEAN);
      return next(id === 'share' ? `You break it open on the deck, and count it out in two heaps: ${moneyText(c - theirs)} to you${theirs ? `, and ${moneyText(theirs)} among the hands` : ''}.` : `You have it carried to your cabin, and shut the door. ${moneyText(c)}. When you come out, everyone is looking at something else.`);
    }
    if (id === 'hold') {
      let room = this.room(), n = 0;
      for (const l of x.lots) {
        const k = Math.min(l[1], room);
        if (!k) continue;
        this.s.cargo.take(l[0], k, !clean(x));
        l[1] -= k;
        room -= k;
        n += k;
      }
      x.lots = x.lots.filter((l) => l[1] > 0);
      return next(`${n} lots come across, slung from the yard, till ${x.lots.length ? 'there is no room for another bale' : 'her hold is empty'}.${clean(x) ? '' : ' They have her owner\'s mark on them: no honest factor will touch them.'}`);
    }
    if (id === 'irons') {
      const c = x.rover ? this.s.rovers.captain(x.rover) : null;
      this.end(x);
      return next(c ? `${cap(plainName(c))} ${{ courtly: 'holds out both wrists, and asks only that it should be done quickly, and by somebody clean', greedy: 'offers you a third of everything, and then half, and is still offering when the hatch goes down', cruel: 'says nothing at all, and has to be carried' }[c.temper]}.` : '');
    }
    if (id === 'sign') {
      const n = Math.min(crew.bunksLeft(ship), Math.floor(r() * (x.kind === 'pirate' ? 4 : 3)) + (x.struck ? 1 : 0)), names = crew.press(ship, n, `${x.seed}`, x.kind === 'pirate');
      return next(names.length ? `${listAnd(names)} step${names.length > 1 ? '' : 's'} over the rail to you, and ${names.length > 1 ? 'do' : 'does'} not look back.` : 'Nobody steps forward. Somebody spits.');
    }
    if (id === 'ask') {
      const m = this.hear(...this.s.voyages.at());
      return next(m ? `One of them buys his supper with it: ${m.name}. Nobody there asks where a thing came from, or whose it was. (It is on your chart now.)` : 'They tell you a great deal, and none of it is a place.');
    }
    if (id === 'look') return next('You go over the rail. (On deck: her hold is down her own hatch. T, when you have seen enough: back to this.)');
    // And done with her.
    const land = (text: string, spared = false): string => {
      if (x.rover && !x.ended) this.s.rovers.lost(x.rover, spared);
      this.d.sail = undefined;
      if (this.s.deck.on) this.s.deck.boarding.end();
      else if (this.s.voyages.v) this.s.voyages.v.board = undefined;
      return text;
    };
    if (id === 'prize') {
      const to = this.harbour(x), hands = this.spare(x, ship);
      if (!to || !hands) return next('There are not the hands for it.');
      const [lon, lat] = this.s.voyages.at(), days = Math.max(1, (kmBetween(lon, lat, to.lon, to.lat) * 1.4) / (HULLS[x.hull].kmDay * 0.8));
      this.s.ships.prize({ name: x.name, hull: x.hull, sound: x.sound, lots: x.lots, stolen: !clean(x), to, days }, hands, ship);
      if (x.lawful) this.s.marque.prize(HULLS[x.hull].price * RESALE * x.sound);
      return land(`${listAnd(hands.map((h) => h.p.given))} go across, and her people go into the boats. She falls off, and gathers way for ${to.name}: ${Math.ceil(days)} days, if nothing eats her.`);
    }
    if (id === 'burn') {
      if (!clean(x)) this.add(x.realm, PRICE_BURNT);
      return land(`They pull away in their boats, and stop, and watch. She burns to the water in an hour. ${x.kind === 'pirate' ? 'The hands cheer, the first few minutes.' : 'Nobody cheers.'}`);
    }
    return land(x.kind === 'pirate' ? `You leave them their lives, a barrel of water, and no way of doing it again this month.${x.rover && !x.ended ? ` ${cap(plainName(this.s.rovers.captain(x.rover)))} takes off a hat to you, and does not smile.` : ''}` : 'You cast off. She lies where she is a long while, as if she did not believe it.', true);
  }

  // ---- What comes of it -----------------------------------------------------------------------------

  /** Given up, or beaten by a realm's ship: carried in to its nearest port, and before its court. */
  async carried(): Promise<void> {
    const s = this.s, realm = this.arrested, ship = this.ship;
    this.arrested = null;
    this.d.sail = undefined;
    if (realm === null || !s.voyages.v) return;
    const [lon, lat] = s.voyages.at(), m = (s.markets.nodes ?? []).filter((x) => x.port && x.realm === realm && !this.isHaven(x)).sort((a, b) => kmBetween(lon, lat, a.lon, a.lat) - kmBetween(lon, lat, b.lon, b.lat))[0];
    s.deck.gone(true);
    if (ship) {
      s.cargo.move(`ship:${ship.id}`, 'aboard');
      s.cargo.lose(1, () => 0.999);
      s.ships.lose(ship);
    }
    s.voyages.v = null;
    s.state.yielded = false;
    // (They want the wanderer alive, for the court, and their surgeon is a good one.)
    const h = s.health();
    if (s.player) careFor(s.player, this.g.time, 0.95);
    if (h) h.d.blood = Math.max(h.d.blood, h.bloodMax() * 0.8);
    this.g.say(`You are put in irons, are sewn up by a surgeon who does not speak to you, and lie in the dark, and hear your own ship sailed by strangers.${m ? ` It is ${m.name}, when they bring you up into the light.` : ''}`, undefined, 'hurt');
    if (!m) {
      s.voyages.bide(48);
      s.toLocalAt(lon, lat);
      return;
    }
    s.voyages.bide(Math.min(240, Math.max(12, Math.round(kmBetween(lon, lat, m.lon, m.lat) / 6))));
    const site = await s.world.site(m.id, { lon: m.lon, lat: m.lat }).catch(() => null), keep = site?.site?.places.find((p) => p.role === 'prison' && p.z === undefined);
    s.toLocalAt(keep?.lon ?? m.lon, keep?.lat ?? m.lat);
    await s.loadAround(6);
    const place = { id: m.id, name: m.name }, price = Math.max(1, this.price(realm));
    s.law.charge(place, 'piracy', this.d.heads[realm]?.name ?? 'the realm', this.g.time, price);
    const sen = s.law.sentence(m.id, harshness(site?.site?.cultureIndex)), inv = this.inv, paid = Law.pay(sen.fine, inv?.money() ?? 0);
    if (!sen.hang && paid.paid) inv?.pay(paid.paid);
    this.g.say(sen.hang ? 'The court does not sit long. You are to hang at dawn.' : `The court takes ${paid.paid ? moneyText(paid.paid) : 'nothing, there being nothing to take'}, and gives you ${sen.days + paid.days} days.`, undefined, 'hurt');
    this.d.posted = [...new Set([...(this.d.posted ?? []), m.id])];
    await s.prison.commit({ place, days: sen.days + paid.days, stocks: false, deserted: false, condemned: sen.hang, charge: sen.for });
  }

  /** Each turn: the charge posted where the wanderer goes; answered for, forgotten; prizes come in, ships seized. */
  run(): void {
    const s = this.s, now = this.g.time, day = Math.floor(now / DAY), town = s.justice.settlement();
    if (!s.voyages.v) this.d.sail = undefined;
    if (town && !this.haven(town.id)) {
      const realm = s.markets.at(town.id)?.realm ?? -1, price = this.price(realm), was = this.d.posted?.includes(town.id);
      if (was && price && !s.law.charged(town.id, 'piracy')) {
        // (Served, or pardoned there: the realm has had its due.)
        this.clear(realm);
      } else if (price && !was && now - this.d.heads[realm].t > WORD_DAYS * DAY) {
        s.law.charge(town, 'piracy', this.d.heads[realm].name, now, price);
        this.d.posted = [...(this.d.posted ?? []), town.id];
        this.g.say(`There is a board by the gate, and a drawing on it. It is not a good likeness. It is good enough: piracy, ${moneyText(price)}.`, undefined, 'hurt');
      }
    }
    if (day === this.lastDay) return;
    this.lastDay = day;
    if (town && this.haven(town.id) && !this.d.havens.includes(town.id)) {
      this.d.havens.push(town.id);
      this.g.say(`Nobody on the quay at ${town.name} looks at you, and they take care that you should see it. It is that sort of port. (A haven: marked cargo and stolen ships are bought here.)`);
    }
    for (const [k, h] of Object.entries(this.d.heads)) if (!this.price(Number(k))) {
      this.clear(Number(k));
      this.g.say(`It is a long time since anyone in ${h.name} has spoken your name.`);
    }
    for (const ship of [...s.ships.own]) {
      if (ship.due !== undefined && now >= ship.due) {
        ship.due = undefined;
        this.g.say(`Word comes that ${ship.name} is come in safe to ${ship.at.name}.`);
      }
      const h = ship.at.port && ship !== this.ship ? this.d.heads[s.markets.at(ship.at.port)?.realm ?? -1] : undefined;
      if (h && this.shut(ship.at.port) && now - h.t > WORD_DAYS * DAY) {
        s.ships.lose(ship);
        this.g.say(`${cap(ship.name)} has been seized at ${ship.at.name}, in the name of ${h.name}, and her crew turned out on the quay.`, undefined, 'hurt');
      }
    }
  }

  // ---- At a harbour, and a court --------------------------------------------------------------------

  /** What can be done about it at a place: the harbourmaster's bounty; a pardon at the realm's keep or town hall (screens/place-scene.ts). */
  optionsAt(p: SitePlace, siteId: string): { id: string; label: string; why?: string }[] {
    const m = this.s.markets.at(siteId), price = this.price(m?.realm), money = this.inv?.money() ?? 0, out: { id: string; label: string; why?: string }[] = [];
    if (!m || this.isHaven(m)) return out;
    if (p.kind === 'dock' && this.d.bounty && m.port) out.push({ id: 'pirate:bounty', label: `Claim the bounty on the pirates you have taken (${moneyText(this.d.bounty)})`, ...(price ? { why: 'The harbourmaster has a paper on you, too.' } : {}) });
    if (price && /^(keep|castle|townhall|moot|moot hall|citadel)$/.test(p.role ?? p.kind)) out.push({ id: 'pirate:pardon', label: `Buy a pardon for piracy (${moneyText(this.pardon(price))})`, ...(money < this.pardon(price) ? { why: 'You have not the coin.' } : {}) });
    return out;
  }
  private pardon(price: number): number {
    return Math.round(price * PARDON_OVER);
  }
  act(id: string, siteId: string): string {
    const m = this.s.markets.at(siteId), inv = this.inv;
    if (!m || !inv) return '';
    if (id === 'pirate:bounty') {
      const c = this.d.bounty ?? 0;
      this.d.bounty = undefined;
      inv.earn(c);
      this.s.player?.changed();
      this.s.law.deed({ id: m.id, name: m.name }, 'rid the sea of pirates', 12, this.g.time);
      return `The harbourmaster counts out ${moneyText(c)}, and then, after a moment, shakes your hand. "My brother was a sailor," he says.`;
    }
    const c = this.pardon(this.price(m.realm));
    if (!inv.pay(c)) return 'You have not the coin.';
    this.s.player?.changed();
    const name = this.d.heads[m.realm]?.name ?? 'the realm';
    this.clear(m.realm);
    return `You pay ${moneyText(c)}. A clerk writes for a long time, sands it, and hands it to you without quite touching you. ${cap(name)} has no quarrel with you now.`;
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): PiracyData | undefined {
    const d = this.d;
    return d.sail || d.havens.length || d.bounty || d.taken || Object.keys(d.heads).length ? (JSON.parse(JSON.stringify(d)) as PiracyData) : undefined;
  }
  import(d: PiracyData | undefined): void {
    this.d = d ? { ...(JSON.parse(JSON.stringify(d)) as PiracyData), heads: { ...d.heads }, havens: [...(d.havens ?? [])] } : { heads: {}, havens: [] };
    this.arrested = null;
    this.lastDay = -1;
  }
}
