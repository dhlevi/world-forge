/**
 * The fey and their two courts (docs/design/fey.md, N60; rules/fey.ts, who they are, what they say and their numbers).
 *
 * - **Who is about:** those of a grove, a spring, an oasis or a mine, at their own hours (their court's season the more); and those come upon
 *   in the country, by the ground, the hour and the season. They are people of the bubble with a creature's form, known by their ids alone.
 * - **Regard:** each court's own, by gifts, words kept or broken, and what is done to their folk and their trees.
 * - **Bargains:** a gift for a thing not done for a year and a day, or for a name or a memory at once.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { check } from '../../actors/checks';
import { Skills, Traits } from '../../actors/components/index';
import { SKILLS } from '../../actors/data/skills';
import { moneyText } from '../../actors/components/money';
import { Inventory } from '../../actors/items/inventory';
import { itemName, makeItem, type Item } from '../../actors/items/item';
import { banesOf } from '../../rules/combat';
import {
  ASKS, AT_HOME, COURTS, FEY, FOE, FRIEND, GIFTS, HAUNTS, ILL, ILL_D, KNOCKERS, LEFT, LUCK, MEETS, MEMORY, MEMORY_LEAST, NAMES, REGARD, SEASON, SIGHT, standing, STOLEN, TERM_D, TRICKS, VEIL,
  type Court, type FeyKind, type Gift, type Hours, type Land, type Price, type Term,
} from '../../rules/fey';
import { LORDLY } from '../../rules/fey-courts';
import { cap, cheb, DAY } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { residentOf, someone } from '../quests/deeds';
import type { PlaySession } from '../session';
import { Courts, type CourtsData } from './courts';

export interface Deal {
  id: string;
  who: string;
  name: string;
  court: Court;
  gift: Gift;
  ask: Term | Price;
  since: number;
  until?: number;
  over?: 'kept' | 'broken';
}
export interface FeyData {
  seelie: number;
  unseelie: number;
  known?: boolean;
  /** Each court told the wanderer's name, or a name; and whether it was the true one. */
  named: Partial<Record<Court, 'true' | 'false'>>;
  deals: Deal[];
  /** Until when a broken word is ill luck. */
  ill?: number;
  /** The day each was last given something, for those lately given to; what a pixie has of the wanderer's; those met and gone, till when. */
  fed: Record<string, number>;
  took: Record<string, number>;
  gone: Record<string, number>;
  /** Their rings and villages (game/fey/courts.ts). */
  courts?: CourtsData;
}
export interface Said { id: string; label: string; why: string | null }
interface Offer { gift: Gift; ask: Term | Price; skill?: string }

/** How near (tiles) a haunt must be for its folk to be there, and how far off they are let go. */
const NEAR = 45, FAR = 75;
/** A stretch of country (tiles) and of time (hours) in which one may or may not be met. */
const CELL = 300, WATCH_H = 4;
const isTerm = (a: Term | Price): a is Term => a !== 'name' && a !== 'memory';

export class Fey {
  d: FeyData = Fey.fresh();
  /** The hidden villages, and work for the courts (game/fey/courts.ts). */
  readonly courts: Courts;
  /** Those told of when first seen, and struck; what is offered in the talk now. */
  private readonly seen = new Set<string>();
  private readonly struck = new Set<string>();
  private offer: (Offer & { id: string }) | null = null;
  private tried = '';

  constructor(private readonly s: PlaySession) {
    this.courts = new Courts(s, this);
  }

  static fresh(): FeyData {
    return { seelie: 0, unseelie: 0, named: {}, deals: [], fed: {}, took: {}, gone: {} };
  }
  /** Whether there are any in this world: only where there are other peoples than humankind. */
  get here(): boolean {
    return this.s.o.settings.races !== false;
  }
  private get g() {
    return this.s.game;
  }
  private get now(): number {
    return this.s.game.time;
  }
  private hash(k: string): number {
    return hashString(`${this.s.o.settings.seed}#fey#${k}`);
  }
  private chance(k: string): number {
    return (this.hash(k) % 10000) / 10000;
  }

  // ---- Who one is ----------------------------------------------------------------------------------------

  isFey(id: string): boolean {
    return id.startsWith('fey:');
  }
  kindOf(id: string): FeyKind {
    return id.split(':')[1] as FeyKind;
  }
  formOf(id: string): Species | undefined {
    return this.isFey(id) ? SPECIES_BY_ID.get(this.kindOf(id)) : undefined;
  }
  courtOf(id: string): Court {
    // (Those of a village are of its court, whatever they are.)
    if (/^fey:[a-z_]+:[SU]-/.test(id)) return id.split(':')[2].startsWith('S') ? 'seelie' : 'unseelie';
    const c = FEY[this.kindOf(id)].court;
    return c === 'either' ? (this.hash(id) % 2 ? 'seelie' : 'unseelie') : c;
  }
  nameOf(id: string): string {
    const list = NAMES[this.courtOf(id)];
    return list[this.hash(`${id}#name`) % list.length];
  }
  /** The court whose half of the year it is. */
  season(): Court {
    return this.s.skyNow.season === 'spring' || this.s.skyNow.season === 'summer' ? 'seelie' : 'unseelie';
  }
  private hoursNow(h: Hours): boolean {
    const t = (this.now % DAY) / 3600, { rise, set } = this.s.people.sun;
    return h === 'any' || (h === 'day' ? t >= rise && t < set : h === 'night' ? t >= set || t < rise : (t >= set - 1.5 && t < set + 3) || (t >= rise - 2 && t < rise + 1));
  }
  /** Whether a kind is out now, of a court: its hours, and the year. */
  private out(k: FeyKind): boolean {
    return this.hoursNow(FEY[k].hours) && !(FEY[k].winters && this.s.skyNow.season === 'winter');
  }

  // ---- Who is about ---------------------------------------------------------------------------------------

  /** Those of them on the map (for the population, which sends off whoever is not told of). */
  people(): PlacedPerson[] {
    return this.about().map((r) => r.p);
  }
  private about(): Resident[] {
    return [...this.s.people.everyone()].filter((r) => this.isFey(r.p.id) && r.present);
  }

  /** Each turn on the local map: who comes, who goes, and what has been done to them. */
  turn(): void {
    if (!this.here || this.s.state.mode !== 'local') return;
    for (const r of this.about()) this.attend(r);
    this.courts.turn();
    if (!this.courts.d.in && this.about().length < 4) {
      this.haunts();
      this.meets();
    }
  }
  private attend(r: Resident): void {
    const g = this.g, id = r.p.id, k = this.kindOf(id), sees = r.z === g.z && g.isVisible(r.x, r.y);
    if (r.harmedBy === 'player' && !this.struck.has(id)) {
      this.struck.add(id);
      this.regards(this.courtOf(id), REGARD.struck);
      this.d.known = true;
      if (!r.fight || SHY.has(k)) return this.goes(r, sees ? `${cap(this.the(r))} looks at the place, and then at you; and there is nobody there.` : null, 30);
    }
    if (r.fight || r.talking || r.plight) return;
    if (sees && !this.seen.has(id)) {
      this.seen.add(id);
      if (!Courts.ofVillage(id)) g.say(FEY[k].seen);
      if (k === 'pixie') this.filches(id);
      this.d.known = true;
    }
    if (this.courts.d.in && Courts.ofVillage(id)) return;
    if (cheb(r, g.px, g.py) > FAR || (!this.out(k) && !sees)) this.s.people.drop(r);
  }
  private the(r: Resident): string {
    return `the ${this.formOf(r.p.id)!.name}`;
  }
  /** One is gone, and not to be met again for so many days. */
  private goes(r: Resident, say: string | null, days = 1): void {
    if (say) this.g.say(say);
    this.d.gone[r.p.id] = this.now + days * DAY;
    r.talking = false;
    this.s.people.drop(r);
    r.present = false;
    this.s.redraw();
  }
  /** One has died (game/law/justice.ts). */
  died(id: string, by: boolean): void {
    if (!this.isFey(id)) return;
    if (by) {
      this.regards(this.courtOf(id), REGARD.killed);
      this.g.say('What lies there is leaves, and a little wet earth. A long way off, something stops singing.', undefined, 'hurt');
    }
  }

  /** The folk of the groves, springs, oases and mines about. */
  private haunts(): void {
    const g = this.g, day = Math.floor(this.now / DAY);
    for (const room of this.s.below.roomsAbout()) {
      const at = { x: room.x + (room.w >> 1), y: room.y + (room.h >> 1), z: room.z };
      if (cheb(at, g.px, g.py) > NEAR || !g.map.loaded(at.x, at.y)) continue;
      const key = `${room.place}#${room.n}`, hit = room.kind === 'grove' ? HAUNTS.find(([re]) => re.test(room.name)) : /^(cave|mine)$/.test(room.kind) && room.n === 2 ? ([/./, 'knocker', KNOCKERS] as const) : undefined;
      if (!hit || this.chance(`${key}#has`) >= hit[2]) continue;
      const [, k] = hit, id = `fey:${k}:${this.hash(key).toString(36)}`, court = this.courtOf(id);
      if (!this.out(k) || this.chance(`${id}#${day}`) >= (this.season() === court ? AT_HOME.own : AT_HOME.other) || (this.d[court] <= FOE * 2 && k !== 'nymph_oasis')) continue;
      this.bring(id, at);
    }
  }
  /** One come upon in the country. */
  private meets(): void {
    const g = this.g;
    if (g.z !== null || this.s.justice.settlement() || this.s.indoors()) return;
    const cell = `${Math.floor(g.px / CELL)},${Math.floor(g.py / CELL)}#${Math.floor(this.now / 3600 / WATCH_H)}`;
    if (this.tried === cell) return;
    this.tried = cell;
    const land = this.land();
    if (!land) return;
    for (const [k, p] of MEETS[land]) {
      const id = `fey:${k}:${this.hash(`${cell}#${k}`).toString(36)}`;
      if (!this.out(k) || this.chance(`${cell}#${k}#met`) >= p * (this.season() === this.courtOf(id) ? SEASON.own : SEASON.other)) continue;
      return void this.bring(id, { x: g.px, y: g.py, z: null }, 8, 16);
    }
  }
  /** What sort of country the wanderer stands in. */
  land(): Land | null {
    const g = this.g;
    if (this.s.homesteads.at(g.px, g.py)) return 'home';
    let trees = 0, wet = 0, bog = 0, grass = 0, n = 0;
    for (let dy = -18; dy <= 18; dy += 3) for (let dx = -18; dx <= 18; dx += 3) {
      const x = g.px + dx, y = g.py + dy;
      if (!g.map.loaded(x, y)) continue;
      n++;
      const gd = GROUND_TILES[g.map.groundAt(x, y, null)];
      if (/marsh|black_water|bog/.test(gd?.name ?? '')) bog++;
      else if (gd?.water) wet++;
      else if (/grass|meadow|heath/.test(gd?.name ?? '')) grass++;
      if (g.map.objectName(x, y, null)?.startsWith('tree')) trees++;
    }
    if (!n) return null;
    return bog / n > 0.08 ? 'marsh' : trees / n > 0.05 ? 'wood' : wet / n > 0.06 ? 'water' : grass / n > 0.5 ? 'open' : null;
  }
  /** Sets one down by a spot, if it may be there. */
  bring(id: string, at: { x: number; y: number; z: number | null }, min = 0, max = 4): Resident | null {
    const s = this.s, k = this.kindOf(id), was = residentOf({ s }, id);
    if (was?.present) return was;
    if (s.people.dead.has(id) || (this.d.gone[id] ?? 0) > this.now) return null;
    delete this.d.gone[id];
    const name = this.nameOf(id), female = /^nymph|dryad|nixie/.test(k) || (!/satyr|centaur|knocker/.test(k) && this.hash(`${id}#f`) % 2 === 0);
    const p: PlacedPerson = {
      ...someone({ s }, id, 'fey', 0, FEY[k].trade, at), id, name, given: name, female, age: 30, people: 'the fey', household: COURTS[this.courtOf(id)].name, homeId: id, role: Courts.isLord(id) ? LORDLY : 'member',
      plan: [{ from: 0, to: 24, act: 'leisure', place: 'out', at }], day: Math.floor(this.now / DAY),
    };
    return s.people.bring(p, this.g, at, min, max, () => this.g.dice.random());
  }

  // ---- Regard --------------------------------------------------------------------------------------------

  /** A court's regard moved; the other's a little the other way, for what is gained. */
  regards(c: Court, by: number): void {
    const o: Court = c === 'seelie' ? 'unseelie' : 'seelie', was = this.d[c], to = (n: number) => Math.max(-100, Math.min(100, n));
    this.d.known = true;
    this.d[c] = to(was + by);
    if (by > 0) this.d[o] = to(this.d[o] - by * REGARD.other);
    for (const [line, up] of [[FRIEND, true], [FOE, false]] as const) if (up ? was < line && this.d[c] >= line : was > line && this.d[c] <= line) this.g.say(up ? `You are spoken well of in ${COURTS[c].name}. (Journal, Great foes and the fey.)` : `You are ill spoken of in ${COURTS[c].name}. Look to your nights.`);
  }
  iron(): boolean {
    const inv = this.s.player?.get(Inventory);
    return !!inv?.d.items.some((i) => i.loc?.at === 'hand' && banesOf(i).includes('iron'));
  }
  /** How one of them takes the wanderer now. */
  mood(r: Resident): number {
    return this.d[this.courtOf(r.p.id)] - (this.iron() ? REGARD.iron : 0);
  }

  // ---- Talk ---------------------------------------------------------------------------------------------

  /** What one says when spoken to; null for anyone who is not of them. */
  greets(r: Resident): string | null {
    if (!this.isFey(r.p.id)) return null;
    this.d.known = true;
    this.offer = null;
    const f = FEY[this.kindOf(r.p.id)], m = this.mood(r);
    return this.iron() && m > FOE ? 'You have iron in your hand. Put it away, and we may both forget I saw it.' : this.courts.lordly(r.p.id, 'greets') ?? f.greets[m >= 8 ? 0 : m > FOE ? 1 : 2];
  }
  /** Things carried that one would like, one of each sort. */
  private liked(k: FeyKind): Item[] {
    const got = new Map<string, Item>();
    for (const i of this.s.player?.get(Inventory)?.d.items ?? []) if (FEY[k].likes.test(i.def) && !got.has(i.def)) got.set(i.def, i);
    return [...got.values()].slice(0, 4);
  }
  options(r: Resident): Said[] | null {
    const id = r.p.id;
    if (!this.isFey(id)) return null;
    const k = this.kindOf(id), f = FEY[k], court = this.courtOf(id), out: Said[] = [], add = (x: string, label: string, why: string | null = null) => void out.push({ id: `fe:${x}`, label, why });
    if (k === 'will_o_wisp') {
      add('follow', 'Follow it');
      return out;
    }
    if (this.offer?.id === id) {
      add('take', this.offer.ask === 'name' ? 'Very well. It is...' : 'I will. I give you my word.');
      add('no', 'No. I think not.');
      return out;
    }
    if (!this.s.people.opinions.has(id, 'name')) add('who', 'What are you?');
    add('court', 'Whose are you?');
    if (this.d.took[id]) add('back', 'May I have my coin back, please?');
    const fed = this.d.fed[id] === Math.floor(this.now / DAY);
    for (const i of this.liked(k)) add(`give:${i.uid}`, `Give it ${itemName({ ...i, qty: 1 })}`, fed ? 'You have given it something today.' : null);
    const iron = this.iron() ? 'It will not, while you have iron in your hand.' : null, m = this.mood(r);
    if (!this.d.named[court] && k !== 'pixie') {
      add('name', 'Tell it your name');
      add('false', 'Tell it a name that is not yours (Deception)');
    }
    if (f.grants) add('bargain', 'What would you give me, and for what?', iron ?? (m < 0 ? 'It would not bargain with you.' : this.make(r) ? null : 'It has nothing more to offer you.'));
    if (/^(dryad|nymph_water|nymph_oasis)$/.test(k)) add('mend', 'I am hurt. Would you see to it?', iron ?? (m < FRIEND ? 'It would have to like you better.' : this.d.fed[`${id}#mend`] > this.now ? 'It has done that for you this month.' : null));
    if (this.d.deals.some((x) => x.who === id && x.ask === 'thanks' && !x.over)) add('thanks', 'Thank you.');
    out.push(...this.courts.options(r, iron));
    return out;
  }
  choose(r: Resident, oid: string): string {
    const o = this.options(r)?.find((x) => x.id === oid), id = r.p.id, k = this.kindOf(id), court = this.courtOf(id), s = this.s, [, what, arg] = oid.split(':');
    if (!o || o.why) return 'Not now.';
    switch (what) {
      case 'who':
        s.people.opinions.learn(id, r.p.name, ['name'], this.now);
        return `${this.courts.lordly(id, 'is') ?? FEY[k].what} You may call me ${r.p.given}. It is not my name.`;
      case 'court': return COURTS[court].says;
      case 'give': return this.give(r, arg);
      case 'back': {
        const c = this.d.took[id];
        delete this.d.took[id];
        s.player?.get(Inventory)?.earn(c);
        s.player?.changed();
        this.regards(court, 2);
        return `You ASKED! Nobody ever asks! Here! (${cap(moneyText(c))}, and rather sticky.)`;
      }
      case 'name':
        this.d.named[court] = 'true';
        this.regards(court, REGARD.name);
        return 'Thank you. That is a real one; I can feel it wriggle. I shall take care of it. You should take care of me.';
      case 'false': {
        const won = !!s.player && check(s.player, 'deception', { difficulty: 45, now: this.now }).ok;
        this.d.named[court] = 'false';
        this.regards(court, won ? REGARD.falseTold : REGARD.falseCaught);
        return won ? 'What a good plain name. We shall call you by it, and you must be sure to answer.' : 'No, it is not. It does not fit you anywhere. You have given me a dead thing in a bag, and called it a present.';
      }
      case 'bargain': {
        const x = this.make(r)!;
        this.offer = { ...x, id };
        const a = ASKS[x.ask].ask.replace('{skill}', this.skillName(x.skill));
        return `${cap(GIFTS[x.gift].offer)}. And you will ${a}. ${isTerm(x.ask) ? 'If you keep your word, it is yours for good. If you do not, I shall know before you do.' : 'That is the whole of it. There is nothing written small.'}`;
      }
      case 'no':
        this.offer = null;
        return 'As you like. It was a good one. You will think of it, some night.';
      case 'take': return this.strike(r);
      case 'mend':
        this.d.fed[`${id}#mend`] = this.now + 30 * DAY;
        s.company.fate.breathe();
        s.player?.changed();
        return 'Hold still. There. I have put it somewhere else. No, I will not tell you where; you would only go and look at it.';
      case 'thanks':
        this.breaks('thanks');
        return 'Oh, now you have done it. You have gone and SAID it.';
      case 'follow': return this.follow(r);
    }
    return this.courts.choose(r, what, arg);
  }
  private give(r: Resident, uid: string): string {
    const s = this.s, inv = s.player?.get(Inventory), it = inv?.d.items.find((i) => i.uid === uid), id = r.p.id, k = this.kindOf(id), court = this.courtOf(id);
    if (!inv || !it) return 'You have not that any more.';
    const what = itemName({ ...it, qty: 1 }), day = Math.floor(this.now / DAY);
    inv.takeOne(it);
    s.player?.changed();
    this.d.fed[id] = day;
    this.regards(court, this.season() === court ? REGARD.liked : REGARD.gift);
    if (k === 'knocker') {
      const h = this.chance(`${id}#ore#${day}`), ore = h < 0.08 ? 'gold_ore' : h < 0.25 ? 'silver_ore' : h < 0.4 ? 'rough_gem' : h < 0.7 ? 'copper_ore' : 'iron_ore', got = makeItem(ore, { qty: 2 });
      this.g.ground.put(this.g.px, this.g.py, [got]);
      return `Ah. ${cap(what)}. That is manners. We knocked this out on Tuesday; it is no use to us, it will not go in soup. (${cap(itemName(got))}, at your feet.)`;
    }
    if (k === 'pixie') {
      const got = makeItem('berries', { qty: 2 });
      this.g.ground.put(this.g.px, this.g.py, [got]);
      return `For ME? You have to have something back, it is the rules! (${cap(itemName(got))}, dropped on you from a height.)`;
    }
    return ['It is well chosen. I shall not say thank you: we do not, you know. It shuts the door.', `${cap(what)}! You have been listening to somebody's grandmother. Good.`, 'You did not have to. That is the only sort worth having.'][this.hash(`${id}#${day}`) % 3];
  }
  /** What one would offer: a gift not had yet, for a thing not already promised. The same all day. */
  private make(r: Resident): Offer | null {
    const f = FEY[this.kindOf(r.p.id)], live = this.d.deals.filter((x) => x.over !== 'broken'), h = this.hash(`${r.p.id}#deal#${Math.floor(this.now / DAY)}`);
    if (this.d.deals.some((x) => x.who === r.p.id && !x.over)) return null;
    const gifts = (f.grants ?? []).filter((x) => !live.some((y) => y.gift === x) && (x !== 'weeds' || this.s.homesteads.list.length > 0)), skill = this.skilled();
    const asks = (f.asks ?? []).filter((x) => (isTerm(x) ? !live.some((y) => y.ask === x && !y.over) : x === 'name' ? this.d.named[this.courtOf(r.p.id)] !== 'true' : !!skill));
    if (!gifts.length || !asks.length) return null;
    const ask = asks[(h >>> 8) % asks.length];
    return { gift: gifts[h % gifts.length], ask, ...(ask === 'memory' ? { skill: skill! } : {}) };
  }
  /** One of the three things the wanderer knows best (but not the best). */
  private skilled(): string | null {
    const lv = Object.entries(this.s.player?.get(Skills)?.d.levels ?? {}).filter(([, n]) => (n ?? 0) >= MEMORY_LEAST).sort((a, b) => b[1]! - a[1]!);
    return lv.length ? (lv[Math.min(lv.length - 1, 1 + (this.hash(`#${Math.floor(this.now / DAY)}`) % 2))][0]) : null;
  }
  private skillName(id: string | undefined): string {
    return SKILLS.find((x) => x.id === id)?.name.toLowerCase() ?? 'something';
  }
  private strike(r: Resident): string {
    const x = this.offer!, s = this.s, court = this.courtOf(r.p.id), known = s.people.opinions.has(r.p.id, 'name');
    this.offer = null;
    this.d.deals.push({ id: `d${this.d.deals.length}`, who: r.p.id, name: known ? r.p.given : this.the(r), court, gift: x.gift, ask: x.ask, since: this.now, ...(isTerm(x.ask) ? { until: this.now + TERM_D * DAY } : { over: 'kept' }) });
    if (x.ask === 'name') this.d.named[court] = 'true';
    if (x.skill) {
      const sk = s.player!.need(Skills);
      sk.d.levels[x.skill] = Math.round((sk.d.levels[x.skill] ?? 0) * (1 - MEMORY) * 100) / 100;
      this.g.say(`Something you knew of ${this.skillName(x.skill)} is gone. You can feel the edges of where it was.`, undefined, 'hurt');
    }
    if (x.gift === 'luck') this.lucky(LUCK);
    this.regards(court, REGARD.taken);
    this.g.say(`A bargain is made: ${this.line(this.d.deals[this.d.deals.length - 1])}`);
    s.player?.changed();
    return 'Done, and done. It is a good thing to have a word with somebody. Mind you keep yours.';
  }
  /** A gift for nothing, from one who has it to give. */
  gives(gift: Gift, r: Resident, court: Court): void {
    this.d.deals.push({ id: `d${this.d.deals.length}`, who: r.p.id, name: r.p.given, court, gift, ask: 'name', since: this.now, over: 'kept' });
    if (gift === 'luck') this.lucky(LUCK);
    this.s.player?.changed();
  }
  private lucky(by: number): void {
    const t = this.s.player?.get(Traits);
    if (t) t.d.luckRest = Math.max(0, Math.min(100, t.d.luckRest + by));
  }

  /** Whether a gift is held: given, and the word for it not broken. */
  has(g: Gift): boolean {
    return this.d.deals.some((x) => x.gift === g && x.over !== 'broken');
  }
  /** A thing done that may have been promised not to be. */
  breaks(what: Term): void {
    for (const x of this.d.deals) {
      if (x.ask !== what || x.over || this.now >= (x.until ?? 0)) continue;
      x.over = 'broken';
      this.g.say(`${ASKS[what].broken} You hear, quite close, somebody draw in a breath. What ${x.name} gave you is gone, and something else has come in its place.`, undefined, 'hurt');
      if (x.gift === 'luck') this.lucky(-LUCK);
      if (!((this.d.ill ?? 0) > this.now)) this.lucky(-ILL);
      this.d.ill = this.now + ILL_D * DAY;
      this.regards(x.court, REGARD.broken * (this.d.named[x.court] === 'true' ? 1.5 : 1));
    }
  }
  /** A tree felled (game/field/woodcraft.ts): a word broken; and in a grove, or by one of them, worse than that. */
  felled(x: number, y: number): void {
    if (!this.here) return;
    this.breaks('tree');
    const grove = this.s.below.roomsAbout().some((r) => r.kind === 'grove' && x >= r.x - 30 && x < r.x + r.w + 30 && y >= r.y - 30 && y < r.y + r.h + 30);
    const who = this.about().find((r) => /dryad|nymph_wood/.test(this.kindOf(r.p.id)) && cheb(r, x, y) < 40);
    if (!grove && !who) return;
    this.regards('seelie', REGARD.grove);
    this.g.say(who ? `${cap(this.the(who))} cries out as it falls, as if it had been struck.` : 'The whole grove goes quiet as it falls. You have the feeling of having spoken in a church.');
  }

  // ---- What they do of themselves --------------------------------------------------------------------------

  /** A pixie met helps itself to a coin or two, but of a friend's. */
  private filches(id: string): void {
    const inv = this.s.player?.get(Inventory);
    if (this.d.seelie >= FRIEND || !inv || this.chance(`${id}#filch`) > 0.5 || inv.money() < 4) return;
    this.d.took[id] = inv.lose(1 + (this.hash(id) % 3));
    this.s.player?.changed();
    this.g.say('There is a small tug at your purse.');
  }
  private follow(r: Resident): string {
    const kind = this.d.unseelie >= FRIEND || this.chance(`${r.p.id}#true`) < 0.35, s = this.s, g = this.g;
    s.advance((kind ? 1 : 2) * 3600);
    if (kind) {
      const got = makeItem('coin_silver', { qty: 4 + (this.hash(r.p.id) % 9) });
      this.goes(r, null, 30);
      g.ground.put(g.px, g.py, [got, makeItem('trinket')]);
      return `You go after it for the best part of an hour, on ground that is always just firm enough. It stops, and goes down into the earth like a candle into a well; and there, when you dig with your hands, is somebody's purse, a hundred years lost. (${cap(itemName(got))} and a trinket, at your feet.)`;
    }
    const n = s.needs();
    if (n) {
      n.d.wet = Math.max(n.d.wet ?? 0, 85);
      n.d.fatigue = Math.min(120, n.d.fatigue + 12);
    }
    this.goes(r, null, 30);
    return 'It keeps the same way ahead of you, however you hurry. When the ground goes you are in to the waist, and the light is out, and something is laughing or it is only the water. It is two hours before you are back where you started.';
  }
  /** Woken from a night's sleep (game/wanderer/body-care.ts): a word broken; a trick; or a thing left. */
  slept(): void {
    const s = this.s, g = this.g, d = this.d;
    if (!this.here || s.state.mode !== 'local') return;
    if (s.indoors()) return this.breaks('roof');
    if (g.z !== null || !d.known) return;
    const day = Math.floor(this.now / DAY), u = this.chance(`night#${day}`), low = Math.min(d.seelie, d.unseelie), inv = s.player?.get(Inventory);
    if (low <= FOE && u < 0.35 && inv) {
      const h = this.hash(`trick#${day}`) % (TRICKS.length + 1), gone = h === TRICKS.length ? inv.lose(3 + (day % 9)) : 0;
      if (gone) s.player?.changed();
      g.say(gone ? STOLEN.replace('{coin}', moneyText(gone)) : TRICKS[h % TRICKS.length]);
      if (!gone) s.advance(900);
    } else if (Math.max(d.seelie, d.unseelie) >= FRIEND && u > 0.88) {
      const it = makeItem(['honey', 'berries', 'nuts', 'mushrooms', 'trinket'][this.hash(`left#${day}`) % 5]);
      g.ground.put(g.px, g.py, [it]);
      g.say(LEFT.replace('{what}', itemName(it)));
    }
  }
  /** What the clock brings: words kept their year and a day, ill luck run out, the fields done in the night. */
  tick(t: number): void {
    const d = this.d;
    if (this.courts.d.in && this.s.state.mode !== 'local') this.courts.soon();
    if (d.ill && t >= d.ill) {
      d.ill = undefined;
      this.lucky(ILL);
      this.g.say('You wake up, or turn round, and find that whatever was at your shoulder has got tired of it.');
    }
    for (const x of d.deals) if (!x.over && x.until !== undefined && t >= x.until) {
      x.over = 'kept';
      this.regards(x.court, REGARD.kept);
      this.g.say(`A year and a day. You kept your word to ${x.name}, and what you were given is yours for good.`);
    }
    if (d.deals.length && this.has('weeds') && (t % DAY) / 3600 < 5) this.s.farms.weeded();
    for (const k of ['gone', 'fed'] as const) for (const [id, n] of Object.entries(d[k])) if (k === 'gone' ? n < t : !id.endsWith('#mend') ? n < t / DAY - 2 : n < t) delete d[k][id];
  }

  // ---- What it comes to ------------------------------------------------------------------------------------

  veil(): number {
    return this.has('veil') && this.g.z === null && !this.s.indoors() ? VEIL : 1;
  }
  sight(): number {
    return this.has('sight') ? SIGHT : 0;
  }
  private line(x: Deal): string {
    return `${GIFTS[x.gift].have} ${x.over === 'kept' ? 'It is yours for good.' : `${ASKS[x.ask].keep}, for ${Math.max(1, Math.ceil(((x.until ?? 0) - this.now) / DAY))} days more.`}`;
  }
  /** For the journal. */
  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    const d = this.d;
    if (!d.known) return [];
    const of = this.season();
    return [{
      id: 'fey', name: 'The fey', who: `the half of the year that is ${COURTS[of].name}'s`,
      word: `In the Seelie court you are ${standing(d.seelie)}; in the Unseelie, ${standing(d.unseelie)}.`,
      lines: [
        ...d.deals.map((x) => (x.over === 'broken' ? `You broke your word to ${x.name}.` : `From ${x.name}: ${this.line(x)}`)),
        ...(d.ill && d.ill > this.now ? ['You have broken your word to them, and you are out of luck.'] : []),
        ...this.courts.destinations().map((x) => `${x.name}: ${x.note}.`),
        ...(Object.values(d.named).includes('true') ? ['They have your name.'] : []),
      ],
    }];
  }
  export(): FeyData | undefined {
    const d = this.d;
    return d.known || d.deals.length || d.seelie || d.unseelie || Object.keys(this.courts.d.rings).length ? structuredClone({ ...d, courts: this.courts.d }) : undefined;
  }
  import(d: FeyData | undefined): void {
    this.d = { ...Fey.fresh(), ...(d ? structuredClone(d) : {}) };
    this.courts.d = { ...Courts.fresh(), ...(this.d.courts ?? {}) };
    this.d.courts = undefined;
  }
}
/** Those who are gone at the first blow. */
const SHY = new Set<FeyKind>(['dryad', 'nymph_wood', 'nymph_water', 'nymph_oasis', 'brownie', 'pixie', 'will_o_wisp']);
